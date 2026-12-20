import java.io.*;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.util.function.BooleanSupplier;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import static java.nio.file.StandardCopyOption.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/**
 * Standalone build and FILE-storage watcher. Does not write to the Minecraft
 * world or the BlueMap tile tree. Targets the bounded MineCGS overworld only.
 */
public final class Atlas {
    static final int TILE=128, WIDTH=Region.WIDTH, DEPTH=Region.DEPTH;
    static final int NX=(WIDTH+TILE-1)/TILE, NZ=(DEPTH+TILE-1)/TILE, N=NX*NZ;
    record Blob(String file,int size,int count){}
    record Stamp(long size,java.nio.file.attribute.FileTime modified){}
    record Input(Map<Path,Stamp> regions,Map<Path,Stamp> tiles,Map<Integer,Stamp> photos,Stamp textures) {}
    record Tile(int x,int z,int w,int d,int h,byte[] coarse,int count,Blob medium,Blob fine,short[] measured,Blob page,String state) {}
    final Path photos;
    final Path region,output,tiles,textures;
    final Region world=new Region();
    ShaderQueue shaders;
    Tile[] current=new Tile[N];
    Input committed;
    String previous="";
    byte[] manifest;
    boolean repair;
    byte[] depthCache;
    Blob lightCache,vanillaCache,patternCache;
    // Track only obsolete assets from this process. Never sweep unrelated files in the web root.
    final Map<String,Long> retired=new HashMap<>();
    Set<String> published=Set.of();
    static String hash(byte[] b) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
        catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
    Atlas(Path input,Path output,Path blue) throws IOException {
        this(input,output,blue,Path.of(System.getProperty("atlas.photo","atlas-photo")));
    }
    Atlas(Path input,Path output,Path blue,Path cache) throws IOException {
        photos=cache.toAbsolutePath().normalize();
        region=input.toRealPath();
        this.tiles=blue==null?null:blue.toRealPath();
        String source=System.getProperty("atlas.textures");
        textures=source!=null?Path.of(source).toAbsolutePath().normalize():
            tiles==null?null:tiles.resolveSibling("textures.json.gz");
        Files.createDirectories(output);
        this.output=output.toRealPath();
        if(this.output.startsWith(region)||region.startsWith(this.output)
                ||tiles!=null&&(this.output.startsWith(tiles)||tiles.startsWith(this.output)))
            throw new IOException("Choose a separate public output directory");
    }
    static Stamp stamp(Path src) throws IOException{
        BasicFileAttributes a=Files.readAttributes(src,BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
        if(!a.isRegularFile())throw new IOException("Expected a regular file "+src.getFileName());
        return new Stamp(a.size(),a.lastModifiedTime());
    }
    static void checkpoint() throws InterruptedIOException {
        if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Atlas stopping");
    }
    Map<Path,Stamp> regionStamps() throws IOException{
        Map<Path,Stamp> m=new LinkedHashMap<>();
        for(int z=Region.Z>>9;z<=((Region.Z+DEPTH-1)>>9);z++)for(int x=Region.X>>9;x<=((Region.X+WIDTH-1)>>9);x++){
            Path file=region.resolve("r."+x+"."+z+".mca");
            m.put(file,stamp(file));
        }
        return m;
    }
    // Reading and decompressing a whole campus can take longer than the
    // interval between saves. Freeze the compressed bytes first. Re-read
    // just the files that changed, always checking the entire set together.
    record RegionRead(Map<Path,Stamp> stamps,Map<Path,byte[]> bytes){
        void decode(Region into,Map<Path,Stamp> prior)throws IOException{
            for(var entry:bytes.entrySet()){
                checkpoint();
                Path f=entry.getKey();
                if(stamps.get(f).equals(prior.get(f)))continue;
                String[] split=f.getFileName().toString().split("\\.");
                into.load(entry.getValue(),Integer.parseInt(split[1]),Integer.parseInt(split[2]));
            }
        }
    }
    static RegionRead freeze(Map<Path,Stamp> expected, Map<Path,Stamp> prior,boolean busy)throws IOException{
        var frozen=new LinkedHashMap<Path,Stamp>();
        var bytes=new LinkedHashMap<Path,byte[]>();
        long start=System.nanoTime();
        for(int attempt=0;attempt<24;attempt++){
            for(Path f:expected.keySet()){
                checkpoint();
                Stamp now=stamp(f);
                if(!busy&&!now.equals(expected.get(f)))throw new IOException("Changed while reading "+f.getFileName());
                if(now.equals(frozen.get(f)))continue;
                if(now.equals(prior.get(f)))bytes.remove(f);
                else{
                    byte[] raw=Files.readAllBytes(f);
                    if(raw.length!=now.size()||!stamp(f).equals(now)){
                        frozen.remove(f);bytes.remove(f);
                        if(!busy)throw new IOException("Changed while reading "+f.getFileName());
                        continue;
                    }
                    bytes.put(f,raw);
                }
                frozen.put(f,now);
            }
            boolean ready=frozen.size()==expected.size();
            for(var item:frozen.entrySet())if(!item.getValue().equals(stamp(item.getKey())))ready=false;
            if(ready)return new RegionRead(Map.copyOf(frozen),bytes);
            if(!busy||elapsed(start)>2)break;
        }
        throw new IOException("Region changed during snapshot");
    }
    Input snapshot() throws IOException{
        Map<Path,Stamp> m=regionStamps(),t=new HashMap<>();
        if(tiles!=null){
            try(var stream=Files.walk(tiles)){
                var it=stream.iterator();
                while(it.hasNext()){
                    checkpoint();
                    Path p=it.next();
                    String s=p.getFileName().toString();
                    if(s.endsWith(".prbm")||s.endsWith(".prbm.gz")||s.endsWith(".png")){
                        Stamp info=stamp(p);
                        if(info.size==0)throw new IOException("Incomplete BlueMap file");
                        t.put(p,info);
                    }
                }
            }
            if(t.isEmpty())throw new IOException("Waiting for BlueMap FILE tiles");
        }
        Map<Integer,Stamp> p=new HashMap<>();
        if(Files.isDirectory(photos)){
            for(int id=0;id<N;id++){
                Path f=photos.resolve(Photo.name(id));
                if(Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS))p.put(id,stamp(f));
                Path page=photos.resolve(Photo.page(id));
                if(Files.isRegularFile(page,LinkOption.NOFOLLOW_LINKS))p.put(N+id,stamp(page));
                Path state=photos.resolve(Photo.stamp(id));
                if(Files.isRegularFile(state,LinkOption.NOFOLLOW_LINKS))p.put(2*N+id,stamp(state));
            }
        }
        Stamp image=textures!=null&&Files.exists(textures,LinkOption.NOFOLLOW_LINKS)?stamp(textures):null;
        if(image==null&&committed!=null&&committed.textures!=null)throw new IOException("Waiting for BlueMap textures");
        return new Input(m,t,p,image);
    }
    static void atomic(Path dest,byte[] b) throws IOException{
        Path tmp=Files.createTempFile(dest.getParent(),".atlas-",".part");
        try{
            try(var out=new FileOutputStream(tmp.toFile())){out.write(b);out.getFD().sync();}
            Files.move(tmp,dest,ATOMIC_MOVE,REPLACE_EXISTING);
        }finally{Files.deleteIfExists(tmp);}
    }
    void publishIndex(byte[] bytes,String version) throws IOException {
        // The small poll target is the last write. Readers seeing a mixed pair retry.
        Path index=output.resolve("atlas.json"), signal=output.resolve("revision.txt");
        byte[] key=(version+"\n").getBytes(UTF_8);
        if(!Files.isRegularFile(index)||!Arrays.equals(bytes,Files.readAllBytes(index)))atomic(index,bytes);
        if(!Files.isRegularFile(signal)||!Arrays.equals(key,Files.readAllBytes(signal)))atomic(signal,key);
        // The homepage can detect this 2-by-1 signal with an ordinary cross-origin
        // image request, even when the map server sends no CORS headers.
        Path ready=output.resolve("ready-v1.png");
        byte[] marker=Surface.encode(new java.awt.image.BufferedImage(2,1,java.awt.image.BufferedImage.TYPE_INT_ARGB));
        if(!Files.isRegularFile(ready,LinkOption.NOFOLLOW_LINKS)||Files.size(ready)!=marker.length||
            !Arrays.equals(marker,Files.readAllBytes(ready)))atomic(ready,marker);
    }
    Blob write(byte[] data,String suffix,int count) throws IOException{
        String key=hash(data);
        String name=key.substring(0,24)+suffix;
        Path file=output.resolve(name);
        if(!Files.exists(file)||!hash(Files.readAllBytes(file)).equals(key))atomic(file,data);
        return new Blob(name,data.length,count);
    }
    Blob write(Quads q) throws IOException{return write(q.packed(),".mq",q.count);}
    boolean valid(Blob b) throws IOException{
        Path f=output.resolve(b.file);
        return Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS)&&Files.size(f)==b.size&&
                b.file.startsWith(hash(Files.readAllBytes(f)).substring(0,24));
    }
    void keep(Set<String> files){
        if(tiles==null)return;
        long now=System.currentTimeMillis();
        for(String s:published)if(!files.contains(s))retired.put(s,now);
        for(String s:files)retired.remove(s);
        published=files;
        // Old tabs may still have outstanding requests. Keep at least a full day of grace.
        retired.entrySet().removeIf(e->{
            String name=e.getKey();
            if(now-e.getValue()<86400000L)return false;
            Path f=output.resolve(name);
            try{
                if(Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS)&&
                        name.startsWith(hash(Files.readAllBytes(f)).substring(0,24)))Files.deleteIfExists(f);
                return true;
            }catch(IOException ignored){return false;}
        });
    }
    static boolean equal(Region.Chunk a,Region.Chunk b){
        return a==b || a!=null&&b!=null&&Arrays.equals(a.states,b.states)&&Arrays.deepEquals(a.sections,b.sections);
    }
    static void mark(boolean[] dirty,int cx,int cz){
        // Include a neighboring tile for cross-boundary faces.
        for(int z=Math.max(0,cz*16-1)/TILE;z<=Math.min(NZ-1,(cz*16+16)/TILE);z++)
            for(int x=Math.max(0,cx*16-1)/TILE;x<=Math.min(NX-1,(cx*16+16)/TILE);x++)dirty[z*NX+x]=true;
    }
    int build(Input input,boolean busy) throws IOException{
        long start=System.nanoTime();
        boolean first=committed==null;
        boolean[] dirty=new boolean[N];
        if(first||repair)Arrays.fill(dirty,true);
        boolean photoEvent=!first&&!committed.photos.equals(input.photos);
        if(photoEvent)for(int id=0;id<N;id++)
            if(!Objects.equals(committed.photos.get(id),input.photos.get(id))||
               !Objects.equals(committed.photos.get(id+N),input.photos.get(id+N))||
               !Objects.equals(committed.photos.get(id+N*2),input.photos.get(id+N*2)))dirty[id]=true;
        // Stage independently so a partial read cannot poison the next comparison.
        Region staging=new Region();
        System.arraycopy(world.chunks,0,staging.chunks,0,world.chunks.length);
        Map<Path,Stamp> prior=first?Map.of():committed.regions;
        int files;
        {
            RegionRead read=freeze(input.regions,prior,busy);
            input=new Input(read.stamps,input.tiles,input.photos,input.textures);
            files=read.bytes.size();
            read.decode(staging,prior);
        }
        int changed=0;
        for(int i=0;i<world.chunks.length;i++)if(!equal(world.chunks[i],staging.chunks[i])){
            mark(dirty,i%Region.CX,i/Region.CX);changed++;
        }
        System.out.printf(Locale.ROOT,"Read %d regions, %d changed chunks, %.2fs%n",files,changed,elapsed(start));
        boolean materialEvent=first||!Objects.equals(committed.textures,input.textures);
        if(changed==0&&!first&&!repair&&!photoEvent&&!materialEvent){
            if(!snapshot().equals(input)&&!busy)throw new IOException("Inputs changed during check");
            publishIndex(manifest,previous);
            System.arraycopy(staging.chunks,0,world.chunks,0,world.chunks.length);
            committed=input;
            if(shaders!=null)shaders.submit(current,world,input,previous);
            System.out.println("No visual changes. Keeping current generation.");
            return 0;
        }
        Swatches swatches=new Swatches();
        boolean terrain=first||changed>0||repair;
        boolean paint=terrain||materialEvent;
        Blob patterns=!paint?patternCache:input.textures==null?null:write(swatches.read(textures),".mat",swatches.loaded.cardinality());
        // Completed exposures never change terrain, occluders or Vanilla.
        if(terrain)staging.updateHeights();
        else{
            System.arraycopy(world.height,0,staging.height,0,world.height.length);
            System.arraycopy(world.tops,0,staging.tops,0,world.tops.length);
            staging.maxHeight=world.maxHeight;
        }
        String[] keys=terrain?Sunlight.keys(staging):Arrays.stream(current).map(Tile::state).toArray(String[]::new);
        byte[] depth=terrain?Surface.project(staging):depthCache;
        Blob light=terrain?write(Surface.compress(depth),".sun",0):lightCache;
        Quads.Grid coarse=new Quads.Grid(staging,4);
        System.out.printf(Locale.ROOT,"Peak height %d, %.2fs%n",staging.maxHeight,elapsed(start));
        Tile[] next=current.clone();
        int updates=0;
        for(int id=0;id<N;id++)if(dirty[id]||!next[id].state().equals(keys[id])){
            checkpoint();
            int x=id%NX*TILE,z=id/NX*TILE,w=Math.min(WIDTH-x,TILE),d=Math.min(DEPTH-z,TILE),h=1;
            for(int j=z;j<z+d;j++)for(int i=x;i<x+w;i++)h=Math.max(h,staging.h(i,j));
            Quads c=Quads.approximate(staging,coarse,x,z,w,d);
            Quads mid=Quads.volume(staging,x,z,w,d),fine=Quads.detail(staging,x,z,w,d);
            String state=keys[id];
            Photo photo=input.photos.containsKey(id)?Photo.read(photos,id,state,w*d,c,mid,fine):null;
            Blob m=write(mid.packed(photo==null?null:photo.faces[1]),".mq",mid.count);
            Blob f=write(fine.packed(photo==null?null:photo.faces[2]),".mq",fine.count);
            byte[] details=photo==null?null:Photo.details(photos,id,fine.count);
            next[id]=new Tile(x,z,w,d,h,c.packed(photo==null?null:photo.faces[0]),c.count,m,f,
                              photo==null?null:photo.top,details==null?null:write(details,".uv",fine.count),state);
            updates++;
            if(updates%60==0)System.out.printf(Locale.ROOT,"Built %d tiles, %.2fs%n",updates,elapsed(start));
        }
        short[] measured=new short[WIDTH*DEPTH];
        int captured=0,seconds=0,remaining=0;
        StringJoiner missing=new StringJoiner(","),pages=new StringJoiner(","),snapshots=new StringJoiner(",");
        for(int id=0;id<N;id++){
            Tile t=next[id];
            if(t.measured==null||t.page==null&&Survey.detail(id)){
                seconds+=Survey.detail(id)?10:t.h>50?4:2;
                remaining++;
            }
            snapshots.add("\""+t.state+"\"");
            if(t.measured==null){missing.add(Integer.toString(id));continue;}
            if(t.page==null&&Survey.detail(id))missing.add(Integer.toString(id));
            if(t.page!=null)pages.add("\""+id+"\":\""+t.page.file+"\"");
            captured++;
            for(int j=0;j<t.d;j++)System.arraycopy(t.measured,j*t.w,measured,(t.z+j)*WIDTH+t.x,t.w);
        }
        var tex=Surface.bake(staging,depth,measured);
        Blob raster=write(Surface.encode(tex),".png",0);
        Blob vanilla=paint?write(Surface.encode(Surface.vanilla(staging,swatches)),".png",0):vanillaCache;
        System.out.printf(Locale.ROOT,"SEUS %d/%d tiles, surface %.2f MiB, %.2fs%n",captured,N,raster.size/1048576.,elapsed(start));
        StringBuilder list=new StringBuilder();
        ByteArrayOutputStream base=new ByteArrayOutputStream();
        long[] sizes=new long[3],counts=new long[3];
        for(Tile t:next){
            if(!list.isEmpty())list.append(",\n");
            base.write(t.coarse);
            list.append("[").append(t.x).append(',').append(t.z).append(',').append(t.w).append(',').append(t.d).append(',').append(t.h);
            list.append(',').append(t.coarse.length).append(',').append(t.count);
            sizes[0]+=t.coarse.length;counts[0]+=t.count;
            int i=1;
            for(Blob a:new Blob[]{t.medium,t.fine}){
                list.append(",\"").append(a.file).append("\"");
                list.append(',').append(a.size).append(',').append(a.count);
                sizes[i]+=a.size;counts[i++]+=a.count;
            }
            list.append("]");
        }
        Blob pack=write(base.toByteArray(),".pack",0);
        String patternsJSON=patterns==null?"":"\"patterns\":\""+patterns.file+"\",\"samples\":"+patterns.count+",\"slots\":"+Texels.names.size()+",\"plains\":true,";
        if(shaders!=null&&remaining>0){
            seconds+=30*Math.max((remaining+79)/80,(seconds+259)/260);
            patternsJSON+="\"bakeSeconds\":"+seconds+",";
        }
        String data=patternsJSON+"\"vanilla\":\""+vanilla.file+"\",\"snapshots\":["+snapshots+"],\"pages\":{"+pages+"},\"unlit\":["+missing+"],\"origin\":["+Region.X+","+Region.Y+","+Region.Z+"],\"size\":["+WIDTH+","+DEPTH+
                "],\"texture\":\""+raster.file+"\",\"light\":\""+light.file+"\",\"base\":\""+pack.file+"\",\"tiles\":[\n"+list+"\n]";
        String version=hash(data.getBytes(UTF_8)).substring(0,20);
        // Read back *all* files referenced by this version before publishing the manifest.
        Set<String> filesForVersion=new HashSet<>();
        if(patterns!=null){
            if(!valid(patterns)){repair=true;throw new IOException("Material page check failed");}
            filesForVersion.add(patterns.file);
        }
        for(Tile t:next){
            if(t.page!=null){
                if(!valid(t.page)){repair=true;throw new IOException("Detail page check failed");}
                filesForVersion.add(t.page.file);
            }
            for(Blob b:new Blob[]{t.medium,t.fine}){
                if(!valid(b)){repair=true;throw new IOException("Tile check failed, will regenerate");}
                filesForVersion.add(b.file);
            }
        }
        for(Blob b:new Blob[]{pack,raster,vanilla,light}){
            if(!valid(b)){repair=true;throw new IOException("Surface check failed, will regenerate");}
            filesForVersion.add(b.file);
        }
        // On a long uninterrupted render, publish the last complete, validated read.
        // Keep its exact stamps so the next poll still sees all writes since then.
        if(!snapshot().equals(input)&&!busy)throw new IOException("New writes while baking, waiting for a stable snapshot");
        String json="{\"format\":"+(captured>0?4:3)+",\"version\":\""+version+"\","+data+"}\n";
        byte[] bytes=json.getBytes(UTF_8);
        checkpoint();
        publishIndex(bytes,version);
        manifest=bytes;
        System.arraycopy(staging.chunks,0,world.chunks,0,world.chunks.length);
        if(terrain){
            System.arraycopy(staging.height,0,world.height,0,world.height.length);
            System.arraycopy(staging.tops,0,world.tops,0,world.tops.length);
            world.maxHeight=staging.maxHeight;
        }
        depthCache=depth;lightCache=light;vanillaCache=vanilla;patternCache=patterns;
        current=next;committed=input;previous=version;repair=false;
        keep(filesForVersion);
        if(shaders!=null)shaders.submit(current,world,input,version);
        System.out.printf(Locale.ROOT,"Published %s, %d/%d tiles, %.2fs%n", version,updates,N,elapsed(start));
        System.out.println("quads "+Arrays.toString(counts)+" bytes "+Arrays.toString(sizes));
        return updates;
    }
    static double elapsed(long start){return (System.nanoTime()-start)*1e-9;}
    // Only the native BlueMap add-on owns the pipe. A broken pipe (server
    // stop, reload or crash) interrupts the worker before it can publish.
    static BooleanSupplier parent(){
        Thread owner=Thread.currentThread();
        var idle=new java.util.concurrent.atomic.AtomicBoolean(false);
        Thread listener=new Thread(()->{
            try{
                for(int b;(b=System.in.read())!=-1;){
                    if(b!='B'&&b!='I')break;
                    idle.set(b=='I');
                }
            }catch(IOException ignored){}
            finally{owner.interrupt();}
        },"Atlas parent");
        listener.setDaemon(true);
        listener.start();
        return idle::get;
    }
    void watch(int quiet,int poll) throws InterruptedException,IOException{
        watch(quiet,poll,()->true);
    }
    void watch(int quiet,int poll,BooleanSupplier idle) throws InterruptedException,IOException{
        // Both the BlueMap add-on and the standalone watcher respect this
        // OS lock. The file holds no data and a crash releases the lock.
        try(var channel=FileChannel.open(output.resolve(".atlas-writer.lock"),StandardOpenOption.CREATE,
                StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS);FileLock lock=channel.tryLock()){
            if(lock==null)throw new IOException("Another Atlas writer is active");
            // BlueMap owns the real SEUS queue. The command-line watcher
            // can also operate against the private Windows runtime.
            boolean engine=Boolean.getBoolean("atlas.supervised")||Files.isDirectory(Path.of("atlas-render/runtime"));
            try(ShaderQueue queue=engine?new ShaderQueue(photos):null){
                shaders=queue;
                Thread displays=new Thread(()->{
                    try{Displays.main(new String[]{region.resolveSibling("entities").toString(),output.toString()});}
                    catch(InterruptedException stopped){Thread.currentThread().interrupt();}
                    catch(Exception ex){System.err.println("Atlas displays: "+ex.getMessage());}
                },"Atlas displays");
                displays.setDaemon(true);
                if(Files.isDirectory(region.resolveSibling("entities")))displays.start();
                try{monitor(quiet,poll,idle);}finally{displays.interrupt();}
            }finally{shaders=null;}
        }
    }
    void monitor(int quiet,int poll,BooleanSupplier idle) throws InterruptedException{
        Input pending=null;
        long since=0,lastCheck=System.nanoTime(),started=0;
        long maxWait=Math.max(5L*quiet,2L*poll);
        while(!Thread.currentThread().isInterrupted()){
            try{
                Input now;
                try{now=snapshot();}
                catch(IOException|UncheckedIOException invalid){
                    // Time spent with missing or partially written inputs is not a busy render.
                    started=0;throw invalid;
                }
                boolean tileEvent=committed==null||!committed.tiles.equals(now.tiles)||!committed.photos.equals(now.photos)
                    ||!Objects.equals(committed.textures,now.textures);
                boolean worldEvent=committed!=null&&!committed.regions.equals(now.regions);
                if(!tileEvent&&!worldEvent&&!repair){
                    pending=null;started=0;
                }else{
                    if(started==0)started=System.nanoTime();
                    if(!now.equals(pending)){pending=now;since=System.nanoTime();}
                    boolean due=elapsed(since)>=quiet;
                    boolean busy=elapsed(started)>=maxWait;
                    // Late world saves and events coalesced by the filesystem get a periodic reconciliation.
                    if((repair||tileEvent||worldEvent&&elapsed(lastCheck)>=60)&&(busy||due&&idle.getAsBoolean())){
                        if(busy)System.out.println("Busy server: checking a bounded snapshot");
                        build(now,busy);lastCheck=System.nanoTime();started=0;pending=null;
                    }
                }
            }catch(Exception ex){
                if(Thread.currentThread().isInterrupted()||ex instanceof InterruptedIOException)return;
                System.err.println("Atlas kept previous manifest: "+ex.getMessage());pending=null;
            }
            Thread.sleep(poll*1000L);
        }
    }
    public static void main(String[] args)throws Exception{
        if(args.length<2||args.length>5)throw new IllegalArgumentException("Atlas REGION OUTPUT [BLUEMAP_TILES [QUIET_SECONDS [POLL_SECONDS]]]");
        Atlas atlas=new Atlas(Path.of(args[0]),Path.of(args[1]),args.length>2?Path.of(args[2]):null);
        if(args.length==2)atlas.build(atlas.snapshot(),false);
        else {
            boolean supervised=Boolean.getBoolean("atlas.supervised");
            try{
                atlas.watch(args.length>3?Math.max(1,Integer.parseInt(args[3])):12,
                        args.length>4?Math.max(1,Integer.parseInt(args[4])):5,supervised?parent():()->true);
            }catch(InterruptedException stop){
                if(!supervised)throw stop;
            }finally{if(supervised)System.out.println("[MineCGS Atlas] Worker stopped");}
        }
    }
}
