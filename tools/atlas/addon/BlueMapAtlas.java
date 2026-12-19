package minecgs.atlas;

import de.bluecolored.bluemap.api.BlueMapAPI;
import de.bluecolored.bluemap.api.RenderManager;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.*;
import java.util.concurrent.TimeUnit;

/**
 * BlueMap's native pack entrypoint. One local, bounded Java worker per
 * running BlueMap instance. No world writes, port, shell, or player commands.
 * The child is this same add-on JAR, with a different main class. Stopping
 * BlueMap closes its input pipe, including when the parent JVM exits.
 */
public final class BlueMapAtlas implements Runnable {
    private BlueMapAPI owner;
    private Thread thread;
    private Process worker;
    private static void log(String message){System.out.println("[MineCGS Atlas] "+message);}

    @Override public void run(){
        BlueMapAPI.onDisable(this::disable);
        BlueMapAPI.onEnable(this::enable);
        log("Listening for BlueMap enable and disable");
    }
    private synchronized void enable(BlueMapAPI api){
        if(owner==api)return;
        if(owner!=null)disable(owner);
        owner=api;
        thread=new Thread(()->supervise(api),"MineCGS Atlas bridge");
        thread.setDaemon(true);
        thread.start();
    }
    private synchronized void disable(BlueMapAPI api){
        if(api!=owner)return;
        owner=null;
        thread.interrupt();
        if(worker!=null)closePipe(worker);
        thread=null;
        log("BlueMap disabled, releasing the Atlas worker");
    }
    private static void closePipe(Process process){
        try{process.getOutputStream().close();}catch(IOException ignored){}
    }
    private static boolean idle(BlueMapAPI api){
        try{
            RenderManager queues=api.getRenderManager();
            return queues.renderQueueSize()==0;
        }catch(UnsupportedOperationException cli){
            // CLI web-only mode has no render manager. The normal file
            // debounce and read-back checks are still applied.
            return true;
        }
    }
    // BlueMap 5.28 exposes the Overworld directory via getSaveFolder on
    // FILE maps. Avoid deriving a path from an arbitrary map display name.
    @SuppressWarnings("deprecation")
    private void supervise(BlueMapAPI api){
        while(!Thread.currentThread().isInterrupted()){
            Process p=null;
            try{
                var map=api.getMap("world").orElseThrow(()->new IOException("Missing map 'world'"));
                Path dimension=map.getWorld().getSaveFolder().toRealPath();
                Path region=dimension.resolve("region").toRealPath();
                Path web=api.getWebApp().getWebRoot().toRealPath();
                Path tiles=web.resolve("maps/world/tiles").toRealPath();
                Path app=web.resolve("atlas").toRealPath();
                Path cache=Path.of("atlas-photo").toAbsolutePath().normalize();
                Path render=Path.of("atlas-render").toAbsolutePath().normalize();
                if(render.startsWith(web)||Files.isSymbolicLink(render)||Files.isSymbolicLink(cache))
                    throw new IOException("Keep the shader runtime and samples private");
                if(!app.startsWith(web)||app.equals(web)||!Files.isRegularFile(app.resolve("index.html"))
                    ||!Files.isRegularFile(region.resolve("r.2.-3.mca"))||cache.startsWith(web)
                    ||Files.isSymbolicLink(app.resolve("data")))
                    throw new IOException("Missing campus or Atlas web files, or unsafe output directory");
                Path jar=Path.of(BlueMapAtlas.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
                if(!Files.isRegularFile(jar)||jar.startsWith(web))throw new IOException("Install the add-on JAR in BlueMap's private packs directory");
                Path java=Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").startsWith("Windows")?"java.exe":"java");
                var cmd=new ProcessBuilder(java.toString(),"-Xmx2304m","-XX:+UseG1GC","-XX:MinHeapFreeRatio=10","-XX:MaxHeapFreeRatio=20","-XX:G1PeriodicGCInterval=12000","-XX:ActiveProcessorCount=2","-Djava.awt.headless=true",
                    "-Datlas.supervised=true","-Datlas.photo="+cache,"-cp",jar.toString(),"Atlas",region.toString(),
                    app.resolve("data").toString(),tiles.toString(),"12","5");
                cmd.redirectOutput(ProcessBuilder.Redirect.INHERIT).redirectError(ProcessBuilder.Redirect.INHERIT);
                synchronized(this){
                    if(owner!=api||Thread.currentThread()!=thread)return;
                    p=cmd.start();
                    worker=p;
                }
                log("Watching world with BlueMap "+api.getBlueMapVersion()+" (worker "+p.pid()+")");
                OutputStream out=p.getOutputStream();
                while(p.isAlive()){
                    out.write(idle(api)?'I':'B');
                    out.flush();
                    if(p.waitFor(3,TimeUnit.SECONDS))break;
                }
                log("Atlas worker exited, retry in 30s");
            }catch(InterruptedException stopped){
                Thread.currentThread().interrupt();
                return;
            }catch(Exception e){
                log("Waiting for a ready FILE map: "+e.getMessage());
            }finally{
                if(p!=null){
                    closePipe(p);
                    synchronized(this){if(worker==p)worker=null;}
                }
            }
            try{Thread.sleep(30_000);}catch(InterruptedException stopped){Thread.currentThread().interrupt();return;}
        }
    }
}
