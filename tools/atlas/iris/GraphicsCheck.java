package minecgs;

import static org.lwjgl.glfw.GLFW.*;
import org.lwjgl.opengl.GL;
import static org.lwjgl.opengl.GL11.*;
import java.util.Locale;
import java.io.IOException;

/** A preflight-only graphics probe. No game, networking, server or saved world. */
public final class GraphicsCheck {
    public static String inspect() throws IOException {
        if (!glfwInit()) throw new IOException("GLFW failed. Check the Windows desktop session and GPU driver.");
        long window=0;
        try {
            glfwDefaultWindowHints();
            glfwWindowHint(GLFW_VISIBLE, GLFW_FALSE);
            glfwWindowHint(GLFW_FOCUSED, GLFW_FALSE);
            glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 3);
            glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 3);
            glfwWindowHint(GLFW_OPENGL_PROFILE, GLFW_OPENGL_CORE_PROFILE);
            window=glfwCreateWindow(32,32,"Atlas graphics check",0,0);
            if(window==0)throw new IOException("No hardware OpenGL context. Check the desktop session.");
            glfwMakeContextCurrent(window);
            GL.createCapabilities();
            String renderer=glGetString(GL_RENDERER);
            String version=glGetString(GL_VERSION);
            if(renderer==null||!renderer.toLowerCase(Locale.ROOT).contains("nvidia"))
                throw new IOException("Selected graphics adapter: "+renderer+". Set this java.exe to high performance / NVIDIA in Windows Graphics settings.");
            return renderer+" / OpenGL "+version;
        }finally{
            if(window!=0){
                glfwMakeContextCurrent(0);
                glfwDestroyWindow(window);
            }
            glfwTerminate();
        }
    }
}
