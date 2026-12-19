import java.io.*;
import java.util.zip.GZIPOutputStream;
import java.nio.*;
import java.util.HashMap;
import static java.lang.Math.*;

/** 12-byte packed rectangles. XYZ in eighth-block units. Faces ±Y, ±Z, ±X. */
final class Quads {
    final ByteArrayOutputStream buf=new ByteArrayOutputStream();
    // One extra ring of cells is enough for vertex occlusion, including at tile edges.
    // The generated attribute stays 12 bytes. Vertex occlusion gets its own byte
    // on the wire, so it cannot multiply the number of palette entries.
    Region local;
    final ByteArrayOutputStream styles=new ByteArrayOutputStream();
    static int opaque(int m){
        int k=Materials.kind(m);
        return m!=0 && k!=Materials.WATER && k!=Materials.GLASS &&
            (Materials.shape(m)==0||Materials.shape(m)==Materials.UPPER)?1:0;
    }
    int corner(int x,int y,int z,int ux,int uz,int vy,int vz){
        int u=opaque(local.at(x+ux,y,z+uz)), v=opaque(local.at(x,y+vy,z+vz));
        return (u&v)!=0?3:u+v+opaque(local.at(x+ux,y+vy,z+uz+vz));
    }
    int occlusion(int face,int x,int y,int z,int a,int b,int mat){
        // Only solid blocks meet at integer corners. Non-cubic pieces still
        // receive sunlight and cast their silhouettes into the shadow texture.
        if(local==null||Materials.shape(mat)!=0||Materials.kind(mat)==Materials.GLOW ||
                Materials.kind(mat)==15 || a>64 || b>64)return 0;
        x>>=3;y>>=3;z>>=3;
        if(face==1)y--;else if(face==3)z--;else if(face==5)x--;
        int dx=face<4?1:0,dz=1-dx,ey=face<2?0:1,ez=1-ey;
        int du=(a>>3)-1,dv=(b>>3)-1;
        int right=x+du*dx,far=z+du*dz;
        return corner(x,y,z,-dx,-dz,-ey,-ez)
              |corner(right,y,far,dx,dz,-ey,-ez)<<2
              |corner(x,y+dv*ey,z+dv*ez,-dx,-dz,ey,ez)<<4
              |corner(right,y+dv*ey,far+dv*ez,dx,dz,ey,ez)<<6;
    }
    static int color565(int c){
        return ((((c>>>16&255)*31+127)/255)<<11)|((((c>>>8&255)*63+127)/255)<<5)|((c&255)*31+127)/255;
    }
    int count;
    void u32(int v){buf.write(v);buf.write(v>>>8);buf.write(v>>>16);buf.write(v>>>24);}
    void add(int face,int x,int y,int z,int a,int b,int mat) {
        if(a<=0||b<=0)return;
        if((x|y|z)<0||x>16383||z>16383||y>4095||a>4095||b>4095)throw new IllegalArgumentException("Overflow in packed quad");
        u32(x|(z<<14)|(Materials.kind(mat)<<28));
        u32(y|(a<<12)|(face<<24)|((b>>>8)<<28));
        int ao=occlusion(face,x,y,z,a,b,mat);
        u32((b<<24)|(ao<<16)|color565(mat));
        if(local!=null){
            // Sample just INSIDE this face. An upper slab or a narrow post
            // can end part way through the source cell in any direction.
            int style=local.textureAt((x-(face==4?1:0))>>3,(y-(face==0?1:0))>>3,
                                      (z-(face==2?1:0))>>3,face);
            styles.write(style);
            styles.write(style>>>8);
        }
        count++;
    }
    byte[] packed() throws IOException{return packed(null);}
    byte[] packed(short[] photo) throws IOException{
        // Separate the transport representation from the GPU buffer. Repeated
        // materials become palette references. Position deltas use whole blocks,
        // with eighth-block offsets and overflow carried verbatim in other planes.
        IntBuffer words=ByteBuffer.wrap(buf.toByteArray()).order(ByteOrder.LITTLE_ENDIAN).asIntBuffer();
        HashMap<Integer,Integer> palette=new HashMap<>();
        byte[] planes=new byte[12*count];
        boolean hasAO=false;
        int px=0,py=0,pz=0;
        for(int i=0;i<count;i++){
            int p=words.get(),q=words.get(),r=words.get();
            int x=p&16383,z=(p>>>14)&16383,y=q&4095;
            int a=(q>>>12)&4095,b=(r>>>24)|((q>>>28)<<8),face=(q>>>24)&15;
            int color=(r&0xffff)|((p>>>28)<<24);
            int ao=(r>>>16)&255;
            if(ao!=0){planes[11*count+i]=(byte)ao;hasAO=true;}
            Integer index=palette.get(color);
            if(index==null){
                index=palette.size();
                if(index>=65535)throw new IOException("Too many distinct materials in tile");
                palette.put(color,index);
            }
            planes[i]=(byte)((x>>3)-px);px=x>>3;
            planes[count+i]=(byte)((z>>3)-pz);pz=z>>3;
            planes[2*count+i]=(byte)((y>>3)-py);py=y>>3;
            planes[3*count+i]=(byte)(a>>3);
            planes[4*count+i]=(byte)(b>>3);
            planes[5*count+i]=(byte)(face|((y>>11)<<3)|((x&7)<<4)|((b&1)<<7));
            planes[6*count+i]=(byte)((z&7)|((y&7)<<3)|((b&6)<<5));
            planes[7*count+i]=(byte)((a&7)|((x>>11)<<3)|((a>>11)<<6)|((b>>11)<<7));
            planes[8*count+i]=(byte)(z>>11);
            planes[9*count+i]=index.byteValue();
            planes[10*count+i]=(byte)(index>>8);
        }
        ByteBuffer table=ByteBuffer.allocate(4+4*palette.size()).order(ByteOrder.LITTLE_ENDIAN);
        table.putShort((short)((photo!=null?0x3441:0x3341)+(hasAO?1:0)+(local==null?0:0x4000))).putShort((short)palette.size());
        palette.forEach((color,index)->table.putInt(4+index*4,color));
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(GZIPOutputStream gz=new GZIPOutputStream(bytes)){
            gz.write(table.array());
            gz.write(planes,0,count*(palette.size()>256?11:10));
            if(hasAO)gz.write(planes,11*count,count);
            if(photo!=null){
                if(photo.length!=count)throw new IOException("Bad photo plane");
                for(int i=0;i<count;i++){
                    planes[i]=(byte)photo[i];
                    planes[i+count]=(byte)(photo[i]>>>8);
                }
                gz.write(planes,0,2*count);
            }
            if(local!=null){
                byte[] ids=styles.toByteArray();
                if(ids.length!=2*count)throw new IOException("Bad material plane");
                for(int i=0;i<count;i++){
                    planes[i]=ids[2*i];
                    planes[count+i]=ids[2*i+1];
                }
                gz.write(planes,0,2*count);
            }
        }
        return bytes.toByteArray();
    }
    // Faces with the same average colour can have different block textures.
    // Keep a separate run for ground under trees or eaves, where the top
    // colour map contains the occluder instead of the receiving surface.
    int mergeKey(int face,int x,int y,int z,int i,int j){
        if(local==null)return 0;
        int xx=(x>>3)+(face<4?i:face==4?-1:0);
        int yy=(y>>3)+(face<2?(face==0?-1:0):j);
        int zz=(z>>3)+(face<2?j:face>=4?i:face==2?-1:0);
        int style=local.textureAt(xx,yy,zz,face)&65535;
        return style|(face==0&&local.h(xx,zz)>yy+1?65536:0);
    }
    // Merge equal cells in a 2D face plane. Works for long ledges as well as large flat roofs.
    void merge(int[] mask,int width,int rows,int face,int x,int y,int z,int step,int dy){
        for(int j=0;j<rows;j++)for(int i=0;i<width;){
            int p=j*width+i,mat=mask[p];
            if(mat==0){i++;continue;}
            int w=1,h=1;
            int key=mergeKey(face,x,y,z,i,j);
            int limit=(key&65536)!=0?8:Integer.MAX_VALUE;
            while(i+w<width&&w<limit&&mask[p+w]==mat&&mergeKey(face,x,y,z,i+w,j)==key)w++;
            outer: while(j+h<rows&&h<limit){
                for(int a=0;a<w;a++)if(mask[p+h*width+a]!=mat||mergeKey(face,x,y,z,i+a,j+h)!=key)break outer;
                h++;
            }
            for(int b=0;b<h;b++)java.util.Arrays.fill(mask,p+b*width,p+b*width+w,0);
            add(face,x+(face<4?i*step:0),y+(face<2?0:j*dy),
                z+(face<2?j*dy:face<4?0:i*step),w*step,h*dy,mat);
            i+=w;
        }
    }
    void box(int x,int y,int z,int w,int h,int d,int m){
        add(0,x,y+h,z,w,d,m);add(1,x,y,z,w,d,m);
        add(2,x,y,z+d,w,h,m);add(3,x,y,z,w,h,m);
        add(4,x+w,y,z,d,h,m);add(5,x,y,z,d,h,m);
    }
    void shape(int x,int y,int z,int b){
        int s=Materials.shape(b);
        switch(s){
            case Materials.HALF->box(x,y,z,8,4,8,b);
            case Materials.UPPER->box(x,y+4,z,8,4,8,b);
            case Materials.THIN->box(x+3,y,z+3,2,8,2,b);
            case Materials.POST->box(x+1,y,z+1,6,8,6,b);
            case Materials.PANE_X->box(x,y,z+3,8,8,2,b);
            case Materials.PANE_Z->box(x+3,y,z,2,8,8,b);
            case Materials.CROSS->{box(x,y,z+3,8,8,2,b);box(x+3,y,z,2,8,8,b);}
            case Materials.PANEL->box(x,y+7,z,8,1,8,b);
            case Materials.LOWER->box(x,y,z,8,1,8,b);
            case Materials.SHORT->box(x+2,y,z+2,4,4,4,b);
            default->{
                box(x,y,z,8,4,8,b);
                if(s<Materials.STAIR_W)box(x,y+4,z+(s==Materials.STAIR_S?4:0),8,4,4,b);
                else box(x+(s==Materials.STAIR_E?4:0),y+4,z,4,4,8,b);
            }
        }
    }
    static int exposed(int b,int neighbor){
        if(b==0||Materials.shape(b)!=0)return 0;
        if(neighbor!=0&&Materials.shape(neighbor)==0)return 0;
        return b;
    }
    /** Voxel detail, with a full-resolution one-block border for cross-tile face rejection. */
    static Quads detail(Region r,int x0,int z0,int w,int d){
        Quads q=new Quads();
        q.local=r;
        int high=1;
        for(int z=z0;z<z0+d;z++)for(int x=x0;x<x0+w;x++)high=max(high,r.h(x,z));
        int[] a=new int[max(w*d,max(w,d)*high)],b=new int[a.length];
        int pitch=w+2, layer=pitch*(d+2);
        int[] v=new int[(high+2)*layer];
        for(int z=-1;z<=d;z++) for(int x=-1;x<=w;x++){
            int height=min(high+1,r.h(x+x0,z+z0));
            for(int y=0;y<height;y++)v[(y+1)*layer+(z+1)*pitch+x+1]=r.at(x+x0,y,z+z0);
        }
        for(int y=0;y<high;y++){
            for(int z=0;z<d;z++)for(int x=0;x<w;x++){
                int idx=(y+1)*layer+(z+1)*pitch+x+1,m=v[idx];
                if(m==0)continue;
                if(Materials.shape(m)!=0){q.shape((x0+x)*8,y*8,(z0+z)*8,m);continue;}
                a[z*w+x]=exposed(m,v[idx+layer]);
                if(y>0)b[z*w+x]=exposed(m,v[idx-layer]);
            }
            q.merge(a,w,d,0,x0*8,(y+1)*8,z0*8,8,8);
            q.merge(b,w,d,1,x0*8,y*8,z0*8,8,8);
        }
        for(int face=2;face<=4;face+=2){
            boolean along=face==2;
            int n=along?w:d,steps=along?d:w,delta=along?pitch:1;
            for(int s=0;s<steps;s++){
                for(int y=0;y<high;y++)for(int i=0;i<n;i++){
                    int idx=(y+1)*layer+((along?s:i)+1)*pitch+(along?i:s)+1,m=v[idx];
                    if(m==0)continue;
                    a[y*n+i]=exposed(m,s==steps-1?0:v[idx+delta]);b[y*n+i]=exposed(m,s==0?0:v[idx-delta]);
                }
                q.merge(a,n,high,face,(x0+(along?0:s+1))*8,0,(z0+(along?s+1:0))*8,8,8);
                q.merge(b,n,high,face+1,(x0+(along?0:s))*8,0,(z0+(along?s:0))*8,8,8);
            }
        }
        return q;
    }

    // Medium LOD combines a 2x2 column footprint but keeps each vertical block
    // separate. A canopy has open air underneath, never an extruded wall.
    static int reduce(Region r,int x,int y,int z){
        int a=r.at(x,y,z),b=r.at(x+1,y,z),c=r.at(x,y,z+1),d=r.at(x+1,y,z+1);
        if((a|b|c|d)==0)return 0;
        if(a==b&&b==c&&c==d)return a&0x0fffffff;
        int m=0,best=0;
        for(int i=0;i<4;i++){
            int v=i==0?a:i==1?b:i==2?c:d;
            if(v==0)continue;
            int n=(v==a?1:0)+(v==b?1:0)+(v==c?1:0)+(v==d?1:0);
            int kind=Materials.kind(v);
            int score=n*3+(kind==Materials.GLASS||kind==Materials.BRICK?2:0);
            if(n==1&&(kind==Materials.LEAF||Materials.shape(v)==Materials.THIN||Materials.shape(v)==Materials.SHORT))continue;
            if(score>best){m=v;best=score;}
        }
        return m&0x0fffffff;
    }
    static Quads volume(Region r,int x0,int z0,int w,int d){
        int nx=w/2,nz=d/2,high=1;
        for(int z=z0;z<z0+d;z++)for(int x=x0;x<x0+w;x++)high=max(high,r.h(x,z));
        Quads q=new Quads();
        int pitch=nx+2,plane=pitch*(nz+2);
        int[] v=new int[(high+2)*plane];
        for(int z=-1;z<=nz;z++)for(int x=-1;x<=nx;x++){
            int xx=x0+x*2,zz=z0+z*2;
            int top=min(high,max(max(r.h(xx,zz),r.h(xx+1,zz)),max(r.h(xx,zz+1),r.h(xx+1,zz+1))));
            for(int y=0;y<top;y++)v[(y+1)*plane+(z+1)*pitch+x+1]=reduce(r,xx,y,zz);
        }
        int[] a=new int[max(nx*nz,max(nx,nz)*high)],b=new int[a.length];
        int[] seen=new int[nx*nz];
        for(int y=high-1;y>=0;y--){
            for(int z=0;z<nz;z++)for(int x=0;x<nx;x++){
                int p=(y+1)*plane+(z+1)*pitch+x+1,m=v[p],i=z*nx+x;
                if(m==0)continue;
                if(v[p+plane]==0)a[i]=seen[i]==0?15<<24:m;
                if(y>0&&v[p-plane]==0)b[i]=m;
                seen[i]=1;
            }
            q.merge(a,nx,nz,0,x0*8,(y+1)*8,z0*8,16,16);
            q.merge(b,nx,nz,1,x0*8,y*8,z0*8,16,16);
        }
        for(int face=2;face<=4;face+=2){
            boolean along=face==2;
            int len=along?nx:nz,rows=along?nz:nx,delta=along?pitch:1;
            for(int j=0;j<rows;j++){
                for(int y=0;y<high;y++)for(int i=0;i<len;i++){
                    int p=(y+1)*plane+((along?j:i)+1)*pitch+(along?i:j)+1,m=v[p];
                    if(m==0)continue;
                    if(v[p+delta]==0||j==rows-1)a[y*len+i]=m;
                    if(v[p-delta]==0||j==0)b[y*len+i]=m;
                }
                q.merge(a,len,high,face,(x0+(along?0:j*2+2))*8,0,(z0+(along?j*2+2:0))*8,16,8);
                q.merge(b,len,high,face+1,(x0+(along?0:j*2))*8,0,(z0+(along?j*2:0))*8,16,8);
            }
        }
        return q;
    }
    /** Coarse blocks keep architectural edges. Greenery uses a quantised canopy height. */
    static final class Grid {
        final int[] ht,mat,sample;
        final int step,width,depth;
        Grid(Region r,int stride){
            step=stride;
            width=Region.WIDTH/step;depth=Region.DEPTH/step;
            ht=new int[width*depth];mat=new int[ht.length];sample=new int[ht.length];
            int[] list=new int[step*step];
            for(int z=0;z<depth;z++)for(int x=0;x<width;x++){
                int index=z*width+x,n=0;
                for(int j=0;j<step;j++)for(int i=0;i<step;i++){
                    int p=(z*step+j)*Region.WIDTH+x*step+i;
                    list[n++]=(r.height[p]<<20)|(j<<8)|i;
                }
                java.util.Arrays.sort(list);
                int cell=list[n*2/3];
                int p=(z*step+((cell>>8)&255))*Region.WIDTH+x*step+(cell&255);
                int h=r.height[p],m=r.tops[p];
                if(Materials.kind(m)==Materials.LEAF&&h>6)h=(h+step/2)/step*step;
                ht[index]=h;mat[index]=m;sample[index]=p;
            }
        }
        int height(int x,int z){return x<0||z<0||x>=width||z>=depth?0:ht[z*width+x];}
    }
    static Quads approximate(Region r,Grid g,int x0,int z0,int w,int d){
        Quads q=new Quads();
        int step=g.step,unit=8*step,n=w/step,l=d/step;
        // Merge coplanar tops even across different colors. The full-resolution bake shades each pixel.
        int[] rows=new int[n*l];
        for(int j=0;j<l;j++)for(int i=0;i<n;i++)rows[j*n+i]=g.height(x0/step+i,z0/step+j);
        for(int j=0;j<l;j++)for(int i=0;i<n;i++){
            int p=j*n+i,h=rows[p];
            if(h==0)continue;
            int a=1,b=1;
            while(i+a<n&&rows[p+a]==h)a++;
            outer:while(j+b<l){
                for(int k=0;k<a;k++)if(rows[p+b*n+k]!=h)break outer;
                b++;
            }
            for(int k=0;k<b;k++)java.util.Arrays.fill(rows,p+k*n,p+k*n+a,0);
            q.add(0,x0*8+i*unit,h*8,z0*8+j*unit,a*unit,b*unit,15<<24);
        }
        for(int face=2;face<6;face++){
            boolean along=face<4;
            int sign=(face%2==0)?1:-1,len=along?n:l,size=along?l:n;
            int[] mask=new int[len*(r.maxHeight+step)];
            for(int j=0;j<size;j++){
                int high=0;
                for(int i=0;i<len;i++){
                    int x=x0/step+(along?i:j),z=z0/step+(along?j:i),p=z*g.width+x;
                    int bottom=(j==0&&sign<0||j==size-1&&sign>0)?0:g.height(x+(along?0:sign),z+(along?sign:0)),top=g.ht[p];
                    if(top<=bottom)continue;
                    high=max(high,top);
                    int mat=g.mat[p],kind=Materials.kind(mat),source=g.sample[p];
                    int xx=source%Region.WIDTH,zz=source/Region.WIDTH;
                    for(int y=bottom;y<top;y++){
                        int m=r.at(xx,y,zz);
                        if(kind==Materials.LEAF&&(m==0||Materials.kind(m)==Materials.LEAF))m=mat;
                        if(m==0){
                            // Project a recessed facade onto its simplified edge.
                            for(int k=1;k<=8&&m==0;k++){
                                m=r.at(xx-(along?0:k*sign),y,zz-(along?k*sign:0));
                                if(m!=0)m=Materials.make(Materials.tint(m,.88),Materials.kind(m),0);
                            }
                            if(m==0)m=0x475768;
                        }
                        if(y<3)m=0x908875;
                        mask[y*len+i]=m;
                    }
                }
                int s=(j+(sign==1?1:0))*step;
                if(high>0)q.merge(mask,len,high,face,(x0+(along?0:s))*8,0,(z0+(along?s:0))*8,unit,8);
            }
        }
        return q;
    }
}
