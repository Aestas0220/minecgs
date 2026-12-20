package minecgs;

import java.nio.file.*;
import java.io.*;
import java.util.*;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.storage.LevelResource;
import net.irisshaders.iris.api.v0.IrisApi;
import org.lwjgl.glfw.GLFW;
import com.mojang.blaze3d.opengl.GlTexture;
import org.lwjgl.opengl.GL11;
import java.nio.*;
import org.lwjgl.system.MemoryUtil;

/** One offline, isolated local renderer. No multiplayer, chat, or edits to the source save. */
public final class AtlasCapture implements ClientModInitializer {
    static final String ID="Atlas-Capture";
    Path output;
    List<String> jobs;
    int ticks,joined,n,settle,stable,lastCount=-1;
    boolean started,done,moving,clockSet,waiting;
    volatile boolean wrote,needDepth;
    volatile String failure;
    String screen="",shot;
    double cx,cy,cz;
    int warm=Integer.getInteger("atlas.warm",15);
    long lastMove;
    final long owner=Long.getLong("atlas.owner",0L);
    final int side=Integer.getInteger("atlas.side",0);
    int sizeChanges;
    public void onInitializeClient(){
        LevelRenderEvents.END_MAIN.register(ctx->{
            if(!needDepth||IrisApi.getInstance().isRenderingShadowPass())return;
            needDepth=false;
            try{
                var cam=ctx.levelState().cameraRenderState;
                String data=Arrays.toString(cam.projectionMatrix.get(new float[16]))+"\n"+Arrays.toString(cam.viewRotationMatrix.get(new float[16]));
                Files.writeString(output.resolve(shot+".matrix"),data);
                var rt=ctx.gameRenderer().mainRenderTarget();
                if(!(rt.getDepthTexture() instanceof GlTexture t))throw new IOException("Missing OpenGL depth target");
                int prev=GL11.glGetInteger(GL11.GL_TEXTURE_BINDING_2D);
                GL11.glBindTexture(GL11.GL_TEXTURE_2D,t.glId());
                ByteBuffer bytes=MemoryUtil.memAlloc(rt.width*rt.height*4);
                try{
                    GL11.glGetTexImage(GL11.GL_TEXTURE_2D,0,GL11.GL_DEPTH_COMPONENT,GL11.GL_FLOAT,bytes);
                    try(var file=java.nio.channels.FileChannel.open(output.resolve(shot+".z"),StandardOpenOption.CREATE,
                            StandardOpenOption.WRITE,StandardOpenOption.TRUNCATE_EXISTING)){
                        while(bytes.hasRemaining())file.write(bytes);
                    }
                }finally{GL11.glBindTexture(GL11.GL_TEXTURE_2D,prev);MemoryUtil.memFree(bytes);}
            }catch(Throwable e){failure=e.toString();}
        });
        ClientTickEvents.END_CLIENT_TICK.register(mc->{
            if(done)return;
            try{tick(mc);}catch(Throwable ex){log("FAIL "+ex);ex.printStackTrace();close(mc);}
        });
    }
    void log(String s){System.out.println("ATLAS_IRIS "+s);}
    void close(Minecraft mc){
        done=true;
        if(mc.level!=null)mc.disconnectWithSavingScreen();
        mc.stop();
    }
    void tick(Minecraft mc)throws Exception{
        if(++ticks==1){
            GLFW.glfwHideWindow(mc.getWindow().handle());
            String gpu=GL11.glGetString(GL11.GL_RENDERER);
            log("GPU "+gpu);
            if(owner>0&&(gpu==null||!gpu.toLowerCase(Locale.ROOT).contains("nvidia")))
                throw new IOException("Set the server Java graphics preference to the NVIDIA GPU");
        }
        if(owner>0&&ticks%20==0&&!ProcessHandle.of(owner).map(ProcessHandle::isAlive).orElse(false)){
            close(mc);return;
        }
        Path root=mc.gameDirectory.toPath().toAbsolutePath().normalize(),world=root.resolve("saves").resolve(ID);
        if(!root.equals(Path.of(System.getProperty("atlas.stage")).toAbsolutePath().normalize())
           ||!root.endsWith("iris-client")||!Files.isRegularFile(root.resolve("capture-only")))
            throw new IOException("Unexpected capture directory");
        if(failure!=null)throw new IOException(failure);
        if(Files.exists(root.resolve("stop"))){close(mc);return;}
        // Windows can constrain a newly created window to the remote desktop.
        // Set the off-screen framebuffer and let the renderer reconfigure it.
        // Never change the desktop mode, crop a finished image or stretch depth.
        if(owner>0&&side!=0){
            if(side<512||side>1600)throw new IOException("Invalid capture size");
            var window=mc.getWindow();
            if(window.getWidth()!=side||window.getHeight()!=side){
                if(waiting||++sizeChanges>5)throw new IOException("Capture surface changed during survey");
                log("RESIZE "+window.getWidth()+"x"+window.getHeight()+" to "+side+"x"+side);
                window.setWidth(side);
                window.setHeight(side);
                mc.framebufferSizeChanged();
                settle=stable=0;
                return;
            }
        }
        var gui=mc.gui.screen();
        String at=gui==null?"none":gui.getClass().getSimpleName();
        if(!at.equals(screen)){log(at);screen=at;}
        if(!started&&gui instanceof TitleScreen&&mc.gui.overlay()==null){
            started=true;
            mc.options.simulationDistance().set(5);
            jobs=Files.readAllLines(root.resolve("views.txt"));
            output=Path.of(System.getProperty("atlas.output"));
            if(!Files.isRegularFile(world.resolve("level.dat")))throw new IOException("No local copy");
            mc.createWorldOpenFlows().openWorld(ID,()->close(mc));
            return;
        }
        var server=mc.getSingleplayerServer();
        if(server==null||mc.player==null||mc.level==null){
            if(ticks>2000)throw new IOException("Unable to load singleplayer copy");
            return;
        }
        if(!server.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize().equals(world)
           ||!mc.player.getGameProfile().name().equals("Atlas_Camera"))throw new IOException("Unexpected world or profile");
        if(++joined<38||gui!=null||mc.gui.overlay()!=null){
            if(joined>850)throw new IOException("Blocked by screen "+at);
            return;
        }
        if(!mc.gui.hud.isHidden())mc.gui.hud.toggle();
        if(waiting){
            if(!wrote||needDepth){
                if(++settle>650)throw new IOException("Render callback missing");
                return;
            }
            waiting=false;moving=false;wrote=false;n++;
        }
        if(n>=jobs.size()){
            log("COMPLETE "+n+" at "+server.overworld().getDefaultClockTime());
            close(mc);return;
        }
        if(!moving){
            String[] row=jobs.get(n).trim().split("\\s+");
            shot=row[0];
            if(!shot.matches("[a-z0-9_-]+"))throw new IOException("Invalid shot name");
            cx=Double.parseDouble(row[1]);cy=Double.parseDouble(row[2]);cz=Double.parseDouble(row[3]);
            float yaw=Float.parseFloat(row[4]),pitch=Float.parseFloat(row[5]);
            mc.options.fov().set(Math.clamp(Integer.parseInt(row[6]),30,105));
            if(!clockSet){
                log("SHADERS "+IrisApi.getInstance().isShaderPackInUse()+" sun arc "+IrisApi.getInstance().getSunPathRotation());
                if(!IrisApi.getInstance().isShaderPackInUse())throw new IOException("Iris shader did not load");
            }
            moving=true;settle=stable=0;lastMove=System.currentTimeMillis();
            server.execute(()->{
                try{
                    var p=server.getPlayerList().getPlayers().getFirst();
                    if(!p.getGameProfile().name().equals("Atlas_Camera"))throw new IOException("Wrong local camera");
                    if(!clockSet){
                        var rules=server.getGameRules();
                        rules.set(GameRules.COMMAND_BLOCKS_WORK,false,server);
                        rules.set(GameRules.ADVANCE_TIME,false,server);
                        rules.set(GameRules.ADVANCE_WEATHER,false,server);
                        rules.set(GameRules.SPAWN_MOBS,false,server);
                        rules.set(GameRules.RANDOM_TICK_SPEED,0,server);
                        rules.set(GameRules.MOB_GRIEFING,false,server);
                        var clock=server.overworld().dimensionType().defaultClock().orElseThrow();
                        server.clockManager().setTotalTicks(clock,Long.getLong("atlas.ticks",8350L));
                        log("Clock "+server.overworld().getDefaultClockTime());
                        clockSet=true;
                    }
                    p.setGameMode(GameType.SPECTATOR);
                    if(!p.teleportTo(server.overworld(),cx,cy-1.62,cz,Set.of(),yaw,pitch,true))failure="Camera move failed";
                }catch(Throwable t){failure=t.toString();}
            });
            return;
        }
        if(++settle>750)throw new IOException("Timed out settling "+shot);
        if(settle<4||mc.player.distanceToSqr(cx,cy-1.62,cz)>.01)return;
        int count=mc.level.getChunkSource().getLoadedChunksCount();
        if(count==lastCount&&mc.levelRenderer.hasRenderedAllSections())stable++;else stable=0;
        lastCount=count;
        if((settle<(n==0?60:warm)||stable<6)&&settle<(n==0?245:115))return;
        var camera=mc.gameRenderer.mainCamera();
        var eye=camera.position();
        // Several simulation ticks can occur before the next render. Wait for
        // the render camera itself to finish the teleport as well as the player.
        if(eye.distanceToSqr(cx,cy,cz)>.0025){stable=0;return;}
        String[] current=jobs.get(n).trim().split("\\s+");
        double delta=Math.IEEEremainder(camera.yRot()-Float.parseFloat(current[4]),360.);
        if(Math.abs(delta)>.01||Math.abs(camera.xRot()-Float.parseFloat(current[5]))>.01||
           Math.abs(camera.getFov()-Integer.parseInt(current[6]))>.02){stable=0;return;}
        var rt=mc.gameRenderer.mainRenderTarget();
        if(owner>0&&(rt.width!=rt.height||side>0&&rt.width!=side))
            throw new IOException("Unexpected capture surface "+rt.width+"x"+rt.height+" (requested "+side+")");
        String meta=String.format(Locale.ROOT,"%s %.8f %.8f %.8f %.5f %.5f %.5f %d %d",
            shot,eye.x(),eye.y(),eye.z(),camera.yRot(),camera.xRot(),camera.getFov(),rt.width,rt.height);
        log("SHOT "+n+" "+meta+" chunks="+count+" ticks="+settle+" ms="+(System.currentTimeMillis()-lastMove));
        needDepth=Boolean.getBoolean("atlas.depth");
        waiting=true;
        final String name=shot;
        Screenshot.takeScreenshot(rt,im->{
            try(im){
                im.writeToFile(output.resolve(name+".png"));
                Files.writeString(output.resolve(name+".txt"),meta+"\n");
                wrote=true;
            }catch(Throwable e){failure=e.toString();}
        });
    }
}
