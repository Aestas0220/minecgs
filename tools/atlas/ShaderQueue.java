import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

/** One coalescing SEUS queue. The CPU publisher owns all files in the web
 * root. This thread only writes private samples with a matching world key. */
final class ShaderQueue implements Runnable,AutoCloseable {
    final Path home,photos;
    final Thread thread;
    final Map<Integer,String> sent=new HashMap<>();
    final Map<Integer,Long> sentAt=new HashMap<>();
    // The front gate is the first camera of the web tour. Start here on a
    // cold install, then serve newly changed tiles ahead of the old backlog.
    int cursor=11*Atlas.NX+5;
    final Map<Integer,String> changed=new LinkedHashMap<>();
    // A whole camera run takes several minutes. In continuously loaded
    // chunks even a vine growing during that time invalidates its result.
    // Debounce only repeated edits to the same pending key's area. The
    // CPU preview and the first edit of a finished tile remain immediate.
    static final long SETTLE=TimeUnit.MINUTES.toNanos(4);
    final Map<Integer,Long> editedAt=new HashMap<>();
    final Set<Integer> settling=new HashSet<>();
    final Set<Integer> retryViews=new HashSet<>();
    String idleVersion;
    volatile Snapshot latest;
    volatile boolean closing;
    record Snapshot(Survey.Area[] tiles,Region.Chunk[] chunks,Map<Path,Atlas.Stamp> files,
                    Set<Integer> pending,String version){}
    ShaderQueue(Path photos)throws IOException{
        this.home=RenderHost.home();
        this.photos=photos;
        Files.createDirectories(photos);
        if(!photos.equals(photos.toRealPath()))throw new IOException("Unsafe camera cache");
        thread=new Thread(this,"Atlas SEUS");
        thread.setPriority(Thread.MIN_PRIORITY);
        thread.start();
    }
    synchronized void submit(Atlas.Tile[] tiles,Region world,Atlas.Input input,String version){
        var all=new Survey.Area[tiles.length];
        var pending=new LinkedHashSet<Integer>();
        long now=System.nanoTime();
        for(int i=0;i<tiles.length;i++){
            var t=tiles[i];
            all[i]=new Survey.Area(i,Region.X+t.x(),Region.Z+t.z(),t.w(),t.d(),t.h(),t.state());
            if(t.measured()==null||t.page()==null&&Survey.detail(i)){
                pending.add(i);
                if(latest!=null&&!latest.tiles[i].key().equals(t.state())){
                    Long prior=editedAt.put(i,now);
                    if(prior!=null&&now-prior<SETTLE)settling.add(i);
                    else settling.remove(i);
                    changed.remove(i);
                    changed.put(i,t.state());
                }
            }else{
                changed.remove(i);
                editedAt.remove(i);
                settling.remove(i);
            }
        }
        latest=new Snapshot(all,world.chunks.clone(),Map.copyOf(input.regions()),pending,version);
        notifyAll();
    }
    // next() and select() must agree, especially when only busy tiles
    // remain. Sleep until a new submission or a timed retry in that case.
    private boolean eligible(Snapshot s,int id){
        var t=s.tiles[id];
        return s.pending.contains(id)&&current(t)
            &&(!settling.contains(id)||System.nanoTime()-editedAt.get(id)>=SETTLE)
            &&(!t.key().equals(sent.get(id))||Atlas.elapsed(sentAt.get(id))>=180);
    }
    synchronized Snapshot next()throws InterruptedException{
        while(!closing){
            Snapshot s=latest;
            if(s!=null){
                sent.keySet().removeIf(i->!s.pending.contains(i));
                if(s.pending.isEmpty()&&!s.version.equals(idleVersion))return s;
                for(int i:s.pending)if(eligible(s,i))return s;
            }
            wait(30000);
        }
        throw new InterruptedException();
    }
    static String ids(List<Survey.Selection> batch){
        return batch.stream().map(t->Integer.toString(t.area().id())).toList().toString();
    }
    synchronized List<Survey.Selection> select(Snapshot s)throws IOException{
        var plan=new Survey(s.tiles);
        var batch=new ArrayList<Survey.Selection>();
        // Advance past a failed tile so one unresolved camera does not
        // block other buildings. Each revision still has only one producer.
        var order=new LinkedHashSet<Integer>();
        for(var entry:changed.entrySet())
            if(entry.getValue().equals(s.tiles[entry.getKey()].key()))order.add(entry.getKey());
        // Restore the campus and tour cameras before the outskirts.
        for(int offset=0;offset<s.tiles.length;offset++){
            int id=(cursor+offset)%s.tiles.length;
            if(Survey.detail(id))order.add(id);
        }
        for(int offset=0;offset<s.tiles.length;offset++)order.add((cursor+offset)%s.tiles.length);
        var eyes=new HashSet<Survey.Eye>();
        for(int id:order){
            if(!eligible(s,id))continue;
            var selection=retryViews.contains(id)?plan.retry(s.tiles[id]):plan.sweep(s.tiles[id]);
            eyes.addAll(selection.views());
            eyes.addAll(selection.vertical());
            if(eyes.size()>168)break;
            batch.add(selection);
            if(batch.size()==80)break;
        }
        for(var target:batch)changed.remove(target.area().id());
        return batch;
    }
    boolean current(Survey.Area t){
        var s=latest;
        return !closing&&s.pending.contains(t.id())&&s.tiles[t.id()].key().equals(t.key());
    }
    static final class SourceChanged extends IOException{
        SourceChanged(String why){super(why);}
    }
    // A save in any of the 25 files can change an incoming shadow. Only
    // decode changed files, then compare the selected areas' complete keys.
    // Accept timestamp-only saves and edits unrelated to this batch.
    static Atlas.RegionRead read(Snapshot s,List<Survey.Area> areas,boolean copyAll)throws IOException{
        Atlas.RegionRead read;
        try{read=Atlas.freeze(s.files,copyAll?Map.of():s.files,true);}
        catch(InterruptedIOException stop){throw stop;}
        catch(IOException e){throw new SourceChanged("Camera snapshot not ready: "+e.getMessage());}
        if(!areas.isEmpty()&&!read.stamps().equals(s.files)){
            Region check=new Region();
            System.arraycopy(s.chunks,0,check.chunks,0,s.chunks.length);
            read.decode(check,s.files);
            check.updateHeights();
            String[] keys=Sunlight.keys(check);
            for(var t:areas)if(!keys[t.id()].equals(t.key()))
                throw new SourceChanged("World changed at tile "+t.id()+", deferring stale samples");
        }
        return read;
    }
    static Map<Path,Atlas.Stamp> verified(Snapshot s,List<Survey.Area> areas)throws IOException{
        return read(s,areas,false).stamps();
    }
    static Quads[] meshes(Region blocks,Quads.Grid grid,Survey.Area t){
        int x=t.x()-Region.X,z=t.z()-Region.Z,w=t.w(),d=t.d();
        return new Quads[]{Quads.approximate(blocks,grid,x,z,w,d),Quads.volume(blocks,x,z,w,d),Quads.detail(blocks,x,z,w,d)};
    }
    void commit(Survey.Area t,Projector.Result result)throws IOException{
        Atlas.checkpoint();
        Atlas.atomic(photos.resolve(Photo.name(t.id())),result.photo());
        if(result.relief()!=null)Atlas.atomic(photos.resolve(Photo.page(t.id())),result.relief());
        String state=t.key()+" "+Atlas.hash(result.photo())+"\n";
        Atlas.atomic(photos.resolve(Photo.stamp(t.id())),state.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        sent.put(t.id(),t.key());sentAt.put(t.id(),System.nanoTime());
    }
    void render(RenderHost host,Snapshot snap,int failures)throws IOException,InterruptedException{
        var batch=select(snap);
        if(batch.isEmpty())return;
        long start=System.nanoTime();
        var views=Survey.sequence(batch);
        cursor=(batch.get(batch.size()-1).area().id()+1)%snap.tiles.length;
        RenderHost.status(home,"Queue "+snap.pending.size()+", preparing "+ids(batch)+", "+views.size()+" cameras");
        try(var job=new RenderHost.Session(home)){
            var capture=read(snap,List.of(),true);
            var stale=new HashSet<Integer>();
            if(!capture.stamps().equals(snap.files)){
                var check=new Region();
                System.arraycopy(snap.chunks,0,check.chunks,0,snap.chunks.length);
                capture.decode(check,snap.files);
                check.updateHeights();
                var keys=Sunlight.keys(check);
                for(var target:batch){
                    var t=target.area();
                    if(!keys[t.id()].equals(t.key()))stale.add(t.id());
                }
                if(stale.size()==batch.size())throw new SourceChanged("Waiting for latest world revision");
                batch.removeIf(target->stale.contains(target.area().id()));
                views=Survey.sequence(batch);
            }
            host.prepare(job,capture,views);
            Atlas.checkpoint();
            Region blocks=new Region();
            System.arraycopy(snap.chunks,0,blocks.chunks,0,snap.chunks.length);
            blocks.updateHeights();
            var grid=new Quads.Grid(blocks,4);
            var finish=new HashMap<Survey.Selection,Integer>();
            for(var target:batch){
                int last=-1;
                for(var eye:target.views())last=Math.max(last,views.indexOf(eye));
                for(var eye:target.vertical())last=Math.max(last,views.indexOf(eye));
                finish.put(target,last+1);
            }
            // Decode one tile at a time while the GPU captures later views.
            // No samples leave staging until the client confirms the shader,
            // solar time and complete frame count.
            var ready=new LinkedHashMap<Survey.Area,Projector.Result>();
            var rejected=new HashSet<Integer>();
            RenderHost.Progress project=count->{
                for(var target:batch){
                    Atlas.checkpoint();
                    var t=target.area();
                    if(finish.get(target)>count||ready.containsKey(t)||!current(t))continue;
                    if(rejected.contains(t.id()))continue;
                    try{
                        ready.put(t,new Projector(new Radiance(target,job.frames)).process(meshes(blocks,grid,t)));
                    }catch(InterruptedIOException stop){throw stop;}
                    catch(IOException e){
                        rejected.add(t.id());
                        RenderHost.status(home,"Requeue tile "+t.id()+": "+e.getMessage());
                    }
                }
            };
            host.capture(job,views,failures,project);
            project.accept(views.size());
            retryViews.addAll(rejected);
            if(ready.isEmpty()&&!rejected.isEmpty())throw new IOException("No valid camera samples");
            var valid=new ArrayList<>(ready.keySet());
            var update=read(snap,List.of(),false);
            if(!update.stamps().equals(snap.files)){
                update.decode(blocks,snap.files);
                blocks.updateHeights();
                var keys=Sunlight.keys(blocks);
                valid.removeIf(t->!keys[t.id()].equals(t.key()));
            }
            for(var t:valid)if(current(t)){
                commit(t,ready.get(t));
                retryViews.remove(t.id());
            }
            RenderHost.status(home,"Verified "+valid.size()+"/"+batch.size()+" tiles in "+Math.round(Atlas.elapsed(start))+"s");
        }
    }
    @Override public void run(){
        int failures=0;
        while(!closing){
            try{
                Snapshot pending=next();
                var host=new RenderHost(home);
                if(pending.pending.isEmpty()){
                    idleVersion=pending.version;
                    failures=0;
                    RenderHost.status(home,"Ready, "+pending.tiles.length+" tiles cached, version "+idleVersion);
                    continue;
                }
                idleVersion=null;
                RenderHost.budget(failures);
                render(host,pending,failures);
                failures=0;
            }catch(InterruptedException|InterruptedIOException interrupted){return;}
            catch(Exception|LinkageError|OutOfMemoryError ex){
                if(closing)return;
                // Autosaves and capacity checks say nothing about GPU stability.
                int delay=ex instanceof SourceChanged||ex instanceof RenderHost.CapacityException?
                    15:Math.min(300,20<<Math.min(failures++,4));
                String reason=ex.getMessage()==null?ex.toString():ex.getMessage();
                RenderHost.status(home,"Retry in "+delay+"s: "+reason);
                try{TimeUnit.SECONDS.sleep(delay);}catch(InterruptedException stop){return;}
            }
        }
    }
    @Override public void close(){
        closing=true;
        thread.interrupt();
        boolean restore=Thread.interrupted();
        try{thread.join(12000);}catch(InterruptedException e){restore=true;}
        if(restore)Thread.currentThread().interrupt();
    }
}
