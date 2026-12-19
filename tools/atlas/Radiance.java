import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;
import javax.imageio.ImageIO;
import static java.lang.Math.*;

/** Depth-checked 26.2/Iris exposures. Only the current tile's camera set
 * stays in memory. The original zbuffer is reversed and starts at the bottom. */
final class Radiance {
    static final class Frame {
        final double x,y,z,fx,fy;
        final int w,h;
        final double[] v=new double[16];
        final char[] depths;
        final byte[] rgb;
        final boolean primary;
        static double[] matrix(String text)throws IOException{
            String[] parts=text.replace("[","").replace("]","").strip().split(",\\s*");
            if(parts.length!=16)throw new IOException("Bad view matrix");
            double[] values=new double[16];
            for(int i=0;i<16;i++){
                values[i]=Double.parseDouble(parts[i]);
                if(!Double.isFinite(values[i]))throw new IOException("Bad camera transform");
            }
            return values;
        }
        Frame(Path dir,Survey.Eye cam,boolean primary)throws IOException{
            this.primary=primary;
            var base=dir.resolve(cam.name);
            String[] fields=Files.readString(Path.of(base+".txt")).strip().split("\\s+");
            if(fields.length!=9||!cam.name.equals(fields[0]))throw new IOException("Missing frame metadata");
            x=Double.parseDouble(fields[1]);y=Double.parseDouble(fields[2]);z=Double.parseDouble(fields[3]);
            w=Integer.parseInt(fields[7]);h=Integer.parseInt(fields[8]);
            double yaw=Double.parseDouble(fields[4]),pitch=Double.parseDouble(fields[5]),fov=Double.parseDouble(fields[6]);
            if(!Double.isFinite(x+y+z+yaw+pitch+fov)||abs(x-cam.x)+abs(y-cam.y)+abs(z-cam.z)>.08||
                    abs(IEEEremainder(yaw-cam.yaw,360))>.02||abs(pitch-cam.pitch)>.02||abs(fov-cam.fov)>.05||
                    w!=h||w<512||w>1600)throw new IOException("Camera not settled at "+cam.name);
            var lines=Files.readAllLines(Path.of(base+".matrix"));
            var p=matrix(lines.get(0));
            System.arraycopy(matrix(lines.get(1)),0,v,0,16);
            fx=p[0]*w*.5;fy=p[5]*h*.5;
            if(fx<=0||fy<=0||p[11]!=-1||p[14]<=0||p[15]!=0)throw new IOException("Unsupported camera projection");
            var img=ImageIO.read(Path.of(base+".png").toFile());
            if(img==null||img.getWidth()!=w||img.getHeight()!=h)throw new IOException("Frame size mismatch");
            rgb=new byte[w*h*3];
            depths=new char[w*h];
            // Store linear distance at 1/256 block. The maximum rounding
            // error is under 0.002 blocks, well below the rejection radius.
            byte[] row=new byte[w*4];
            int[] pixels=new int[w];
            var depthsRow=ByteBuffer.wrap(row).order(ByteOrder.LITTLE_ENDIAN);
            int valid=0;
            try(var file=new DataInputStream(new BufferedInputStream(Files.newInputStream(Path.of(base+".z"))))){
                for(int j=h-1;j>=0;j--){
                    file.readFully(row);img.getRGB(0,j,w,1,pixels,0,w);
                    for(int i=0;i<w;i++){
                        int k=j*w+i,c=pixels[i];
                        rgb[3*k]=(byte)(c>>16);rgb[3*k+1]=(byte)(c>>8);rgb[3*k+2]=(byte)c;
                        double raw=depthsRow.getFloat(4*i);
                        if(raw>0&&raw<=1){
                            double d=p[14]/(raw+p[10]);
                            if(d>0&&d<255.996){depths[k]=(char)round(d*256);valid++;}
                        }
                    }
                }
                if(file.read()!=-1)throw new IOException("Oversize depth frame");
            }finally{img.flush();}
            if(cam.name.startsWith("top-")&&valid<w*h/100)
                throw new IOException("Empty overhead depth buffer "+cam.name);
        }
        double normal(double a,double b,double c,int face){
            return (face%2==0?1:-1)*(face<2?y-b:face<4?z-c:x-a);
        }
        boolean sees(double a,double b,double c,double radius){
            double u=a-x,t=b-y,s=c-z,d=-(u*v[2]+t*v[6]+s*v[10]);
            double tx=w*.5/fx,ty=h*.5/fy;
            return d>= -radius&&abs(u*v[0]+t*v[4]+s*v[8])<d*tx+radius*sqrt(1+tx*tx)
                &&abs(u*v[1]+t*v[5]+s*v[9])<d*ty+radius*sqrt(1+ty*ty);
        }
        int color(int at){return (rgb[at*3]&255)<<16|(rgb[at*3+1]&255)<<8|(rgb[at*3+2]&255);}
    }
    final List<Frame> side=new ArrayList<>(),down=new ArrayList<>(),top;
    final Survey.Area area;
    final Map<Integer,List<Frame>> bins=new HashMap<>();
    Radiance(Survey.Selection s,Path frames)throws IOException{
        area=s.area();
        for(var cam:s.views()){Atlas.checkpoint();side.add(new Frame(frames,cam,side.size()<5));}
        top=List.of(side.get(0));
        for(var cam:s.vertical()){Atlas.checkpoint();down.add(new Frame(frames,cam,false));}
    }
    record Weight(Frame cam,double value){}
    List<Frame> choose(double x,double y,double z,int face){
        int i=(int)floor((x-area.x())/12),j=(int)floor((z-area.z())/12),k=(int)floor((y-Region.Y)/12);
        int key=((k*32+j)*32+i)*6+face;
        var list=bins.get(key);
        if(list!=null)return list;
        double a=area.x()+12*i+6,b=Region.Y+12*k+6,c=area.z()+12*j+6;
        List<Weight> ranked=new ArrayList<>();
        for(var cam:side){
            double dir=cam.normal(a,b,c,face);
            if(dir< -6||!cam.sees(a,b,c,11))continue;
            double u=cam.x-a,v=cam.y-b,w=cam.z-c,dist2=u*u+v*v+w*w;
            if(dist2>247*247)continue;
            ranked.add(new Weight(cam,cam.fx*max(2,dir)/(dist2+35)));
        }
        ranked.sort(Comparator.comparingDouble(Weight::value).reversed());
        list=new ArrayList<>();
        for(var item:ranked)if(list.size()<7||item.cam.primary)list.add(item.cam);
        bins.put(key,list);
        return list;
    }
    static int sample(List<Frame> views,double x,double y,double z,int f,int kind){
        double best=0;
        int color=-1;
        for(int idx=0;idx<views.size();idx++){
            var c=views.get(idx);
            double normal=c.normal(x,y,z,f);
            if(normal<.08)continue;
            double dx=x-c.x,dy=y-c.y,dz=z-c.z;
            var v=c.v;
            double d=-(dx*v[2]+dy*v[6]+dz*v[10]);
            if(d<.18||d>235||normal<d*.09)continue;
            double quality=normal*c.fx/(d*d+.45*(dx*dx+dy*dy+dz*dz));
            if(quality<=best)continue;
            double px=c.w*.5+c.fx*(dx*v[0]+dy*v[4]+dz*v[8])/d;
            double py=c.h*.5-c.fy*(dx*v[1]+dy*v[5]+dz*v[9])/d;
            if(px<1||py<1||px>=c.w-1||py>=c.h-1)continue;
            int pos=(int)py*c.w+(int)px,raw=c.depths[pos];
            if(raw==0)continue;
            double diff=(raw/256.-d)*normal/d;
            double epsilon=.055+.85*d/c.fx+(kind==1?.075:0),err=abs(diff),weight;
            if(err<epsilon)weight=1.-.6*(err/epsilon)*(err/epsilon);
            else if((kind==4||kind==6)&&diff>0&&diff<(kind==4?4:12))weight=.10;
            else if(kind==1&&diff>0&&diff<.65)weight=.14;
            else continue;
            double score=quality*weight*min(1.,.025*min(min(px,py),min(c.w-px,c.h-py)));
            if(score<=best)continue;
            best=score;color=c.color(pos);
            if(best>12)break;
        }
        return color;
    }
    static int mean(double n,double r,double g,double b){
        return n>0?((int)round(r/n)<<16)|((int)round(g/n)<<8)|(int)round(b/n):-1;
    }
    // Consistent vertical lens for large roofs. Reject occluded taps before
    // weighting them. The influence of each frame vanishes at all four edges.
    int ground(double x,double y,double z,int kind){
        double red=0,green=0,blue=0,total=0;
        for(int index=0;index<down.size();index++){
            var c=down.get(index);
            double dx=x-c.x,dz=z-c.z,d=c.y-y;
            if(d<.2||abs(dx)>d||abs(dz)>d)continue;
            var v=c.v;
            double px=c.fx*(dx*v[0]+dz*v[8])/d,py=-c.fy*(dx*v[1]+dz*v[9])/d;
            double wx=1-4*px*px/(c.w*c.w),wy=1-4*py*py/(c.h*c.h);
            if(wx<=0||wy<=0)continue;
            double u=px+c.w*.5-.5,t=py+c.h*.5-.5;
            if(u<0||u>=c.w-1||t<0||t>=c.h-1)continue;
            int i=(int)u,j=(int)t;
            double a=u-i,b=t-j,weight=(wx*wy)*(wx*wy),eps=.049+.53*d/c.fx;
            for(int q=0;q<4;q++){
                int pos=(j+(q>>1))*c.w+i+(q&1);
                int raw=c.depths[pos];
                if(raw==0||abs(raw/256.-d)>eps)continue;
                double tap=weight*((q&1)!=0?a:1-a)*((q&2)!=0?b:1-b);
                int rgb=c.color(pos);
                red+=(rgb>>16)*tap;green+=(rgb>>8&255)*tap;blue+=(rgb&255)*tap;total+=tap;
            }
        }
        return total>.00001?mean(total,red,green,blue):sample(top,x,y,z,0,kind);
    }
}
