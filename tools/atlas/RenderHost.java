import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Private, Windows-only render client. Invoked in the Atlas worker, never on
 * a Minecraft tick thread. Uses the 26.2 CLIENT jar already cached by BlueMap.
 * All executable dependencies are pinned in this add-on, not in the web root. */
final class RenderHost {
    static final String CLIENT="40896ee9f1e2bec3c934daac7e93d41e9e3d9c2f8ae0ca366d52ffbfd1afa290";
    static final String SHADER="SEUS-Renewed-v1.0.1.zip";
    final Path home,runtime,game;
    final List<Path> libraries=new ArrayList<>();
    final Map<String,Path> dependencies=new LinkedHashMap<>();
    final Path javaBin;
    static final String OPTIONS="""
        version:4903
        onboardAccessibility:false
        renderDistance:12
        simulationDistance:5
        graphicsPreset:"fancy"
        maxFps:40
        guiScale:2
        enableVsync:false
        lang:en_us
        pauseOnLostFocus:false
        soundCategory_master:0.0
        tutorialStep:none
        fullscreen:false
        inactivityFpsLimit:"afk"
        mipmapLevels:4
        chunkSectionFadeInTime:0.0
        fovEffectScale:0.0
        bobView:false
        resourcePacks:[]
        ao:true
        """;
    static final String IRIS="enableShaders=true\nshaderPack="+SHADER+
        "\nmaxShadowRenderDistance=32\ncolorSpace=SRGB\ndisableUpdateMessage=true\n";
    static Path home()throws IOException{
        Path dir=Path.of("atlas-render").toAbsolutePath().normalize();
        Files.createDirectories(dir);
        if(!dir.toRealPath().equals(dir)||Files.isSymbolicLink(dir))throw new IOException("Expected local atlas-render folder");
        return dir;
    }
    static Path client()throws IOException{
        String file="minecraft-client-26.2.jar";
        for(String sub:new String[]{"bluemap","bluemap/data","data","config/bluemap/data"}){
            Path f=Path.of(sub,file);
            if(Files.isRegularFile(f,NOFOLLOW_LINKS)&&Files.size(f)==39193383&&
                    Atlas.hash(Files.readAllBytes(f)).equals(CLIENT))return f.toRealPath();
        }
        throw new IOException("Waiting for BlueMap's 26.2 client cache in bluemap/ or data/");
    }
    RenderHost(Path home)throws IOException{
        this.home=home;
        if(!System.getProperty("os.name").startsWith("Windows")||Runtime.version().feature()<25)
            throw new IOException("Windows x64 desktop with Java 25 is required for SEUS");
        javaBin=Path.of(System.getProperty("java.home"),"bin","java.exe").toRealPath();
        game=client();
        runtime=home.resolve("runtime");
        if(!Files.isDirectory(runtime,NOFOLLOW_LINKS))throw new IOException("Private renderer missing: install atlas-render/runtime next to world");
        if(runtime.toString().contains(File.pathSeparator)||game.toString().contains(File.pathSeparator))
            throw new IOException("Unexpected classpath separator in server folder");
        try(var stream=RenderHost.class.getResourceAsStream("/runtime.sha256")){
            if(stream==null)throw new IOException("Missing add-on runtime manifest");
            for(String line:new String(stream.readAllBytes(),UTF_8).lines().toList()){
                String name=line.substring(65);
                Path f=runtime.resolve(name).normalize();
                if(!f.startsWith(runtime)||!Files.isRegularFile(f,NOFOLLOW_LINKS)||!f.toRealPath().startsWith(runtime)
                    ||Files.size(f)>96*1024*1024||!Atlas.hash(Files.readAllBytes(f)).equals(line.substring(0,64)))
                    throw new IOException("Missing or mismatched private dependency: "+name);
                dependencies.put(name,f);
                if(name.startsWith("libs/"))libraries.add(f);
            }
        }
        if(libraries.isEmpty()||!dependencies.containsKey("mods/atlas_capture.jar")||
            !dependencies.containsKey("shaderpacks/"+SHADER))throw new IOException("Incomplete Atlas private renderer");
    }
    static void status(Path home,String message){
        System.out.println("[Atlas SEUS] "+message);
        try{
            Atlas.atomic(home.resolve("status.txt"),(javaTime()+" "+message+"\n").getBytes(UTF_8));
        }catch(IOException ex){System.err.println("Cannot write private render status: "+ex.getMessage());}
    }
    static String javaTime(){return java.time.Instant.now().toString();}
    record Capacity(int size,int heap,int chunks,int commit,int physical,int vram){}
    static final class CapacityException extends IOException{
        CapacityException(String reason){super(reason);}
    }
    static Capacity budget(int failures)throws IOException,InterruptedException{
        var os=(com.sun.management.OperatingSystemMXBean)java.lang.management.ManagementFactory.getOperatingSystemMXBean();
        // On Windows this counter is commit headroom, not available physical RAM.
        int commit=(int)(os.getFreeSwapSpaceSize()>>20),physical=(int)(os.getFreeMemorySize()>>20);
        int vram=-1;
        Path smi=Path.of(System.getenv("SystemRoot"),"System32","nvidia-smi.exe");
        if(Files.isRegularFile(smi,NOFOLLOW_LINKS)){
            try{
                var probe=new ProcessBuilder(smi.toString(),"--query-gpu=memory.free","--format=csv,noheader,nounits")
                    .redirectError(ProcessBuilder.Redirect.DISCARD).start();
                if(probe.waitFor(4,TimeUnit.SECONDS)&&probe.exitValue()==0){
                    try(var input=probe.inputReader(UTF_8)){
                        String line=input.readLine();
                        if(line!=null&&line.strip().matches("[0-9]{1,8}"))vram=Integer.parseInt(line.strip());
                    }
                }else if(probe.isAlive())probe.destroyForcibly();
            }catch(IOException unavailable){vram=-1;}
        }
        if((commit>=0&&commit<3400)||physical<2850||(vram>=0&&vram<900))
            throw new CapacityException("Waiting for memory: "+commit+" MiB commit, "+physical+" MiB RAM, "+vram+" MiB GPU free");
        if(failures>0||commit<5400||physical<4700||vram>=0&&vram<1600)
            return new Capacity(1024,1664,9,commit,physical,vram);
        if(commit<7600||physical<6100||vram<2600)
            return new Capacity(1280,2048,10,commit,physical,vram);
        return new Capacity(1600,2560,12,commit,physical,vram);
    }
    static final class Session implements AutoCloseable {
        final Path dir,client,frames,world;
        Session(Path home)throws IOException{
            dir=Files.createTempDirectory(home,"survey-");
            client=dir.resolve("iris-client");
            frames=dir.resolve("frames");
            world=client.resolve("saves/Atlas-Capture");
        }
        public void close()throws IOException{
            // Only our own temporary job can be removed. Never traverse symlinks.
            if(!dir.getFileName().toString().startsWith("survey-")||!dir.getParent().equals(home())
               ||Files.isSymbolicLink(dir))throw new IOException("Unexpected survey path");
            try(var paths=Files.walk(dir)){
                for(Path file:paths.sorted(Comparator.reverseOrder()).toList())Files.deleteIfExists(file);
            }
        }
    }
    void prepare(Session job,Atlas.RegionRead regions,List<Survey.Eye> views)throws IOException{
        if(views.isEmpty()||views.size()>168)throw new IOException("Survey size out of bounds");
        if(Files.getFileStore(job.dir).getUsableSpace()<768L*1024*1024+views.size()*17L*1024*1024)
            throw new IOException("Need free space for a private survey");
        Files.createDirectories(job.frames);
        Files.createDirectories(job.client.resolve("config"));
        for(var e:dependencies.entrySet()){
            String name=e.getKey();
            if(name.startsWith("libs/")||name.startsWith("assets/"))continue;
            Path target=name.startsWith("template/")?job.world.resolve(name.substring(9)):job.client.resolve(name);
            Files.createDirectories(target.getParent());
            Files.copy(e.getValue(),target);
        }
        Files.writeString(job.client.resolve("config/iris.properties"),IRIS);
        Files.writeString(job.client.resolve("options.txt"),OPTIONS);
        Files.write(job.client.resolve("views.txt"),views.stream().map(Survey.Eye::line).toList());
        Files.createFile(job.client.resolve("capture-only"));
        Path copy=job.world.resolve("dimensions/minecraft/overworld/region");
        Files.createDirectories(copy);
        // Use the very same private bytes that passed the camera key checks.
        // No second live read while the server writes the next save.
        if(!regions.bytes().keySet().equals(regions.stamps().keySet()))throw new IOException("Missing camera region");
        for(var entry:regions.bytes().entrySet()){
            Atlas.checkpoint();
            Files.write(copy.resolve(entry.getKey().getFileName()),entry.getValue(),StandardOpenOption.CREATE_NEW);
        }
    }
    List<String> command(Session job,Capacity budget){
        int size=budget.size;
        var cp=new StringJoiner(File.pathSeparator);
        for(var f:libraries)cp.add(f.toString());
        cp.add(game.toString());
        String name="Atlas_Camera";
        var uuid=UUID.nameUUIDFromBytes(("OfflinePlayer:"+name).getBytes(UTF_8));
        return List.of(javaBin.toString(),"-Xmx"+budget.heap+"m","-Xms192m","-XX:ActiveProcessorCount=3","-XX:+UseG1GC",
            "-XX:ReservedCodeCacheSize=128m","-XX:TieredStopAtLevel=1","-XX:MinHeapFreeRatio=10","-XX:MaxHeapFreeRatio=20",
            "-Dfile.encoding=UTF-8","--sun-misc-unsafe-memory-access=allow","--enable-native-access=ALL-UNNAMED",
            "-Datlas.stage="+job.client,"-Datlas.output="+job.frames,"-Datlas.owner="+ProcessHandle.current().pid(),
            "-Datlas.ticks=8350","-Datlas.warm=18","-Datlas.depth=true","-Datlas.side="+size,"-cp",cp.toString(),
            "net.fabricmc.loader.impl.launch.knot.KnotClient","--username",name,"--uuid",uuid.toString(),
            "--version","26.2","--gameDir",job.client.toString(),"--assetsDir",runtime.resolve("assets").toString(),
            "--assetIndex","32","--accessToken","0","--width",Integer.toString(size),"--height",Integer.toString(size));
    }
    void capture(Session job,List<Survey.Eye> sequence,int failures)throws IOException,InterruptedException{
        capture(job,sequence,failures,count->{});
    }
    interface Progress {void accept(int count)throws IOException;}
    void capture(Session job,List<Survey.Eye> sequence,int failures,Progress consumer)throws IOException,InterruptedException{
        var budget=budget(failures);
        if(sequence.size()>32&&budget.size>1280)
            budget=new Capacity(1280,budget.heap,10,budget.commit,budget.physical,budget.vram);
        int size=budget.size;
        Files.writeString(job.client.resolve("options.txt"),OPTIONS.replace("renderDistance:12","renderDistance:"+budget.chunks));
        status(home,"Free MiB: commit "+budget.commit+", RAM "+budget.physical+", GPU "+budget.vram+
            ". Camera heap "+budget.heap+", view distance "+budget.chunks);
        var pb=new ProcessBuilder(command(job,budget)).directory(job.client.toFile()).redirectErrorStream(true);
        for(var name:List.of("CLASSPATH","JDK_JAVA_OPTIONS","JAVA_TOOL_OPTIONS","_JAVA_OPTIONS"))pb.environment().remove(name);
        var lines=new java.util.concurrent.atomic.AtomicInteger();
        var done=new java.util.concurrent.atomic.AtomicBoolean();
        var shader=new java.util.concurrent.atomic.AtomicBoolean();
        var gpu=new java.util.concurrent.atomic.AtomicBoolean();
        var clock=new java.util.concurrent.atomic.AtomicBoolean();
        var failure=new java.util.concurrent.atomic.AtomicReference<String>();
        var progress=new java.util.concurrent.atomic.AtomicLong(System.nanoTime());
        Process p=pb.start();
        try{
            p.getOutputStream().close();
            status(home,"Client "+p.pid()+" started, "+sequence.size()+" cameras, "+size+"x"+size);
            Thread logs=new Thread(()->{
                try(var input=p.inputReader(UTF_8);var log=Files.newBufferedWriter(home.resolve("last-client.log"),
                        UTF_8,StandardOpenOption.WRITE,StandardOpenOption.CREATE,StandardOpenOption.TRUNCATE_EXISTING,NOFOLLOW_LINKS)){
                    int bytes=0;
                    for(String line;(line=input.readLine())!=null;){
                        if(line.contains("Using shaderpack: "+SHADER))shader.set(true);
                        if(line.contains("ATLAS_IRIS GPU ")){
                            String device=line.substring(line.indexOf("ATLAS_IRIS GPU ")+15);
                            gpu.set(device.toLowerCase(Locale.ROOT).contains("nvidia"));
                            status(home,"OpenGL "+device);
                        }
                        if(line.contains("ATLAS_IRIS SHADERS true"))clock.set(true);
                        int reason=line.indexOf("ATLAS_IRIS FAIL ");
                        if(reason>=0)failure.set(line.substring(reason+16,Math.min(line.length(),reason+236)));
                        if(line.contains("ATLAS_IRIS SHOT ")){
                            int count=lines.incrementAndGet();
                            progress.set(System.nanoTime());
                            if(count==1||count%12==0||count==sequence.size())status(home,"Captured "+count+"/"+sequence.size());
                        }
                        if(line.contains("ATLAS_IRIS COMPLETE "+sequence.size()+" at 8350"))done.set(true);
                        if(bytes<3_000_000||line.contains("ATLAS_IRIS")){
                            log.write(line);log.newLine();bytes+=line.length();
                            if(line.contains("ATLAS_IRIS"))log.flush();
                        }
                    }
                }catch(IOException e){System.err.println("Atlas private log: "+e.getMessage());}
            },"Atlas client log");
            logs.setDaemon(true);logs.start();
            long start=System.nanoTime();
            while(!p.waitFor(250,TimeUnit.MILLISECONDS)){
                // SHOT precedes the screenshot callback. Only the previous
                // shot has both files closed at this point.
                consumer.accept(lines.get()-1);
                if(Atlas.elapsed(progress.get())>180||Atlas.elapsed(start)>1800)
                    throw new IOException("Render timeout, check Windows graphics session and last-client.log");
            }
            logs.join(5000);
            if(failure.get()!=null)throw new IOException("SEUS camera: "+failure.get());
            if(p.exitValue()!=0||lines.get()!=sequence.size()||!gpu.get()||!clock.get()||!done.get()||!shader.get())
                throw new IOException("SEUS camera failed, check atlas-render/last-client.log and desktop GPU");
        }finally{
            if(p.isAlive()){
                try{Files.createFile(job.client.resolve("stop"));}catch(IOException ignored){}
                try{
                    if(!p.waitFor(4,TimeUnit.SECONDS))p.destroy();
                    if(!p.waitFor(3,TimeUnit.SECONDS))p.destroyForcibly().waitFor(3,TimeUnit.SECONDS);
                }finally{if(p.isAlive())p.destroyForcibly();}
            }
        }
    }
    void graphicsCheck() throws Exception{
        // Load only the signed-off libraries, never a wildcard from the working directory.
        var urls=new ArrayList<java.net.URL>();
        urls.add(RenderHost.class.getProtectionDomain().getCodeSource().getLocation());
        for(var f:libraries)if(f.getFileName().toString().contains("-lwjgl-"))urls.add(f.toUri().toURL());
        try(var loader=new java.net.URLClassLoader(urls.toArray(java.net.URL[]::new),ClassLoader.getPlatformClassLoader())){
            Class<?> probe=Class.forName("minecgs.GraphicsCheck",true,loader);
            try{
                System.out.println("Graphics OK: "+probe.getMethod("inspect").invoke(null));
            }catch(java.lang.reflect.InvocationTargetException e){
                throw new IOException("GPU check: "+e.getCause(),e);
            }
        }
    }
    static void preflight()throws Exception{
        System.out.println("MineCGS Atlas / local check only, no game or server start");
        System.out.println("Java "+Runtime.version()+" at "+System.getProperty("java.home"));
        var host=new RenderHost(home());
        Sunlight.reference();
        System.out.println("Private renderer dependencies OK: "+host.dependencies.size()+" files, client "+host.game.getFileName());
        if(!Files.isRegularFile(Path.of("bluemap/web/atlas/index.html"),NOFOLLOW_LINKS))
            throw new IOException("Missing bluemap/web/atlas/index.html. Merge the entire private package into the server root.");
        Path region=Path.of("world/dimensions/minecraft/overworld/region");
        int count=0;
        for(int z=Region.Z>>9;z<=((Region.Z+Region.DEPTH-1)>>9);z++)
            for(int x=Region.X>>9;x<=((Region.X+Region.WIDTH-1)>>9);x++){
                Path mca=region.resolve("r."+x+"."+z+".mca");
                if(!Files.isRegularFile(mca,NOFOLLOW_LINKS)||Files.size(mca)<8192)
                    throw new IOException("Missing or incomplete campus region: "+mca);
                count++;
            }
        System.out.println("Campus paths OK: "+count+" region files, "+Files.getFileStore(host.home).getUsableSpace()/1048576+" MiB disk available");
        host.graphicsCheck();
        try{
            var c=budget(0);
            System.out.println("Free MiB: commit "+c.commit+", RAM "+c.physical+", GPU "+(c.vram<0?"unknown":c.vram)+
                    ". Expected camera size now: "+c.size+" x "+c.size+".");
        }catch(CapacityException e){
            System.out.println("DEFERRED (automatic retry when resources are free): "+e.getMessage());
        }
        System.out.println("Preflight OK. Start the normal server under this Windows user and Java installation.");
    }
    public static void main(String[] args)throws Exception{
        if(args.length!=0)throw new IOException("Usage: java -cp MineCGS-Atlas-BlueMap.jar RenderHost");
        try{preflight();}
        catch(Exception|LinkageError problem){
            System.err.println("Preflight FAILED: "+problem);
            System.exit(1);
        }
    }
}
