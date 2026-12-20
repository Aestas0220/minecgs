import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.GZIPOutputStream;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import static java.lang.Math.*;
import static java.nio.ByteOrder.LITTLE_ENDIAN;

/** Project Iris colour onto the exact same three meshes used for publication.
 * Never raycast the live server, and never use a face from another generation. */
final class Projector {
    final Radiance camera;
    final Survey.Area area;
    final short[] high,top;
    final byte[] kind;
    final int w,d;
    int visible,lit;
    Projector(Radiance captured){
        camera=captured;
        area=camera.area;w=area.w();d=area.d();
        high=new short[w*d*4];Arrays.fill(high,Short.MIN_VALUE);
        top=new short[w*d];kind=new byte[high.length];
    }
    static final class Face {
        final double x,y,z,a,b;
        final int f,k,colour;
        Face(ByteBuffer q){
            int u=q.getInt(),v=q.getInt(),t=q.getInt();
            x=Region.X+(u&16383)*.125;
            z=Region.Z+((u>>>14)&16383)*.125;
            y=Region.Y+(v&4095)*.125;
            a=((v>>>12)&4095)*.125;
            b=((t>>>24)|((v>>>28)<<8))*.125;
            f=(v>>>24)&15;k=u>>>28;colour=t&65535;
        }
        List<Radiance.Frame> group(Radiance cam){
            return cam.choose(x+(f<4?a*.5:0),y+(f<2?0:b*.5),z+(f<2?b*.5:f<4?0:a*.5),f);
        }
    }
    static int code(int rgb){return min(65534,max(1,Quads.color565(rgb)));}
    static ByteBuffer read(Quads src){return ByteBuffer.wrap(src.buf.toByteArray()).order(LITTLE_ENDIAN);}
    void surface(Quads fine)throws IOException{
        var q=read(fine);
        while(q.hasRemaining()){
            Face s=new Face(q);
            if(s.f!=0)continue;
            int right=min(w*2,(int)ceil((s.x-area.x()+s.a)*2-.5));
            int end=min(d*2,(int)ceil((s.z-area.z()+s.b)*2-.5));
            int begin=max(0,(int)ceil((s.x-area.x())*2-.5));
            for(int j=max(0,(int)ceil((s.z-area.z())*2-.5));j<end;j++)for(int i=begin;i<right;i++){
                int idx=j*w*2+i;
                if(s.y*8>high[idx]){high[idx]=(short)(s.y*8);kind[idx]=(byte)s.k;}
            }
        }
        for(int j=0;j<d;j++){
            Atlas.checkpoint();
            for(int i=0;i<w;i++){
                int n=0,r=0,g=0,b=0;
                boolean exists=false;
                for(int iz=0;iz<2;iz++)for(int ix=0;ix<2;ix++){
                    int at=(j*2+iz)*w*2+i*2+ix;
                    double y=high[at]*.125;
                    if(y<Region.Y)continue;
                    exists=true;
                    double x=area.x()+i+ix*.5+.25,z=area.z()+j+iz*.5+.25;
                    int c=camera.ground(x,y,z,kind[at]);
                    if(c<0)c=Radiance.sample(camera.choose(x,y,z,0),x,y,z,0,kind[at]);
                    if(c<0)continue;
                    r+=c>>16;g+=c>>8&255;b+=c&255;n++;
                }
                if(exists)visible++;
                if(n>0){lit++;top[j*w+i]=(short)code(Radiance.mean(n,r,g,b));}
            }
        }
        if(visible>64&&lit<visible*.65)throw new IOException("Insufficient depth coverage "+lit+"/"+visible);
    }
    boolean exposed(Face s){
        if(s.a<.5||s.b<.5)return false;
        int total=0;
        for(int j=0;j<s.b;j++)for(int i=0;i<s.a;i++){
            double u=s.x-area.x()+i+min(.26,s.a/2),v=s.z-area.z()+j+min(.26,s.b/2);
            if(u<0||v<0||u>=w||v>=d)continue;
            if(s.y*8!=high[(int)(v*2)*w*2+(int)(u*2)]||top[(int)v*w+(int)u]==0)return false;
            total++;
        }
        return total>0;
    }
    static final int[] offsets={1,-1,2,-2};
    int point(Face s,List<Radiance.Frame> selected,double u,double v,int level){
        boolean xy=s.f<4,flat=s.f<2;
        double x=s.x+(xy?u:0),y=s.y+(flat?0:v),z=s.z+(flat?v:xy?0:u);
        int limit=level==3?8:9;
        var group=s.a<=limit&&s.b<=limit?selected:camera.choose(x,y,z,s.f);
        int c=s.f==0?camera.ground(x,y,z,s.k):-1;
        if(c<0)c=Radiance.sample(group,x,y,z,s.f,s.k);
        if(c<0&&!flat&&level<2)for(int i=0;i<(level==0?4:2)&&c<0;i++){
            int t=offsets[i];
            c=Radiance.sample(group,x+(xy?0:t),y,z+(xy?t:0),s.f,s.k);
        }
        return c;
    }
    int face(Face s,int level){
        if(s.k==15||s.f==0&&exposed(s))return 65535;
        var group=s.group(camera);
        if(group.isEmpty())return 0;
        int sx=min(5,max(s.a>=.5?2:1,(int)ceil(s.a*.7)));
        int sy=min(5,max(s.b>=.5?2:1,(int)ceil(s.b*.7)));
        int n=0,r=0,g=0,b=0;
        for(int j=0;j<sy;j++)for(int i=0;i<sx;i++){
            int c=point(s,group,(i+.5)*s.a/sx,(j+.5)*s.b/sy,level);
            if(c<0)continue;
            n++;r+=c>>16;g+=c>>8&255;b+=c&255;
        }
        return n==0?0:code(Radiance.mean(n,r,g,b));
    }
    static byte[] gzip(byte[] src)throws IOException{
        var bytes=new ByteArrayOutputStream();
        try(var z=new GZIPOutputStream(bytes)){z.write(src);}
        return bytes.toByteArray();
    }
    record Result(byte[] photo,byte[] relief,int visible,int lit,int mapped){}
    Result process(Quads... meshes)throws IOException{
        surface(meshes[2]);
        int size=36+top.length*2;
        for(var q:meshes)size+=q.count*2;
        var bytes=ByteBuffer.allocate(size+32).order(LITTLE_ENDIAN);
        bytes.putInt(0x31554553).put(Photo.signature(meshes));
        for(short c:top)bytes.putShort(c);
        List<Patch> patches=new ArrayList<>();
        for(int level=0;level<3;level++){
            var q=read(meshes[level]);
            for(int i=0;i<meshes[level].count;i++){
                if((i&1023)==0)Atlas.checkpoint();
                var s=new Face(q);
                int code=face(s,level);
                bytes.putShort((short)code);
                if(level==2&&code!=0&&area.detailed()&&Patch.use(s))patches.add(new Patch(s,i,code));
            }
        }
        var md=Photo.digest();md.update(bytes.array(),0,size);
        byte[] photo=gzip(bytes.put(md.digest()).array());
        byte[] page=area.detailed()?page(photo,patches,meshes[2].count):null;
        return new Result(photo,page,visible,lit,mapped);
    }
    static final int SIZE=2048;
    int mapped;
    static final class Patch{
        final Face s;
        final int index,code;
        final double factor;
        int u,v,step,w,h;
        Patch(Face s,int index,int code){
            this.s=s;this.index=index;this.code=code;
            boolean gate=s.x>=1241&&s.x<1304&&s.z>=-1210&&s.z<=-1175;
            factor=gate?(s.f>=2?2.25:1.62):min(s.a,s.b)<.35?.73:(s.f<2?.78:1);
        }
        static boolean use(Face s){
            return s.k!=1&&s.k!=6&&s.k!=13&&!(s.k==2&&(s.f!=0||min(s.a,s.b)<.75))&&
                    !(s.k==8&&s.colour==0x8c51)&&s.y>= -61&&s.a*s.b>=.1;
        }
    }
    static int layout(List<Patch> patches,int scale){
        int left=0,y=0,row=0;
        for(var p:patches){
            p.step=max(2,(int)round(p.factor*scale));
            p.w=max(1,(int)round(p.s.a*p.step));p.h=max(1,(int)round(p.s.b*p.step));
            int width=p.w+2,height=p.h+2;
            if(width>SIZE||height>SIZE)return 0;
            if(left+width>SIZE){y+=row;left=0;row=0;}
            if(y+height>SIZE)return 0;
            p.u=left+1;p.v=y+1;left+=width;row=max(row,height);
        }
        return max(1,y+row);
    }
    boolean paint(Patch p,int[] page){
        var s=p.s;
        var group=s.group(camera);
        int[] pixels=new int[p.w*p.h];
        int hits=0,red=0,green=0,blue=0;
        for(int j=0;j<p.h;j++)for(int i=0;i<p.w;i++){
            int c=point(s,group,(i+.5)*s.a/p.w,(j+.5)*s.b/p.h,3);
            pixels[j*p.w+i]=c;
            if(c<0)continue;
            hits++;red+=c>>16;green+=c>>8&255;blue+=c&255;
        }
        if(hits<.14*pixels.length)return false;
        int remaining=pixels.length-hits;
        // Isotropic expansion avoids stretching one shadow across a long roof.
        for(int step=0;remaining>0&&step<max(2,p.step);step++){
            int[] old=pixels.clone();
            for(int j=0;j<p.h;j++)for(int i=0;i<p.w;i++){
                int at=j*p.w+i;
                if(old[at]>=0)continue;
                int n=0,r=0,g=0,b=0;
                for(int a=max(0,j-1);a<=min(p.h-1,j+1);a++)
                    for(int t=max(0,i-1);t<=min(p.w-1,i+1);t++){
                        int c=old[a*p.w+t];if(c<0)continue;
                        n++;r+=c>>16;g+=c>>8&255;b+=c&255;
                    }
                if(n>0){pixels[at]=Radiance.mean(n,r,g,b);remaining--;}
            }
        }
        int fill=p.code!=65535&&s.f!=0?Photo.rgb(p.code)&0xffffff:Radiance.mean(hits,red,green,blue);
        for(int j=-1;j<=p.h;j++)for(int i=-1;i<=p.w;i++){
            int c=pixels[min(p.h-1,max(0,j))*p.w+min(p.w-1,max(0,i))];
            page[(p.v+j)*SIZE+p.u+i]=c<0?fill:c;
        }
        return true;
    }
    byte[] page(byte[] photo,List<Patch> patches,int count)throws IOException{
        patches.sort(Comparator.comparingDouble((Patch p)->p.s.b*p.factor).thenComparingDouble(p->p.s.a*p.factor).reversed());
        int height=0;
        for(int scale=4;scale>=2&&height==0;scale--)height=layout(patches,scale);
        if(height==0)throw new IOException("UV atlas overflow");
        var image=new BufferedImage(SIZE,height,BufferedImage.TYPE_INT_RGB);
        int[] page=((java.awt.image.DataBufferInt)image.getRaster().getDataBuffer()).getData();
        byte[] xy=new byte[count*4];
        for(var p:patches){
            Atlas.checkpoint();
            if(!paint(p,page))continue;
            int code=p.u|(p.v<<11)|(p.step<<22);
            for(int j=0;j<4;j++)xy[p.index+count*j]=(byte)(code>>>(8*j));
            mapped++;
        }
        // Standard JRE encoder: no native libraries in the server JVM.
        // JPEG only carries illumination. Original 16x16 materials stay lossless.
        var jpeg=new ByteArrayOutputStream();
        var writer=ImageIO.getImageWritersByFormatName("jpeg").next();
        try(var out=ImageIO.createImageOutputStream(jpeg)){
            var options=writer.getDefaultWriteParam();
            options.setCompressionMode(javax.imageio.ImageWriteParam.MODE_EXPLICIT);
            options.setCompressionQuality(.95f);
            writer.setOutput(out);
            writer.write(null,new javax.imageio.IIOImage(image,null,null),options);
        }finally{writer.dispose();image.flush();}
        var coords=gzip(xy);
        byte[] body=ByteBuffer.allocate(16+coords.length+jpeg.size()).order(LITTLE_ENDIAN)
            .putInt(count).putInt(coords.length).putInt(SIZE).putInt(height).put(coords).put(jpeg.toByteArray()).array();
        var md=Photo.digest();
        return ByteBuffer.allocate(68+body.length).putInt(0x55563031).put(md.digest(photo)).put(md.digest(body)).put(body).array();
    }
}
