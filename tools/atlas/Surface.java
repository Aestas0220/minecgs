import java.awt.image.*;
import java.util.*;
import java.io.*;
import javax.imageio.ImageIO;

/** One baked texel per ground cell, shared by every LOD. */
final class Surface {
    static final int SIZE=2048;
    static final int[] DX={1,1,0,-1,-1,-1,0,1}, DZ={0,1,1,1,0,-1,-1,-1};
    static int hash(int x,int z){
        int a=x*0x43abc45b ^ z*0x9e3779b9;
        a^=a>>>16;a*=0x7feb352d;a^=a>>>15;return a&65535;
    }
    // Shadow projection along the southwest sunlight onto the y=0 plane.
    // Rasterize tops and the swept front edges. Without the edges a high ledge
    // leaves a light leak in the wall shadow at each voxel boundary.
    static final int SHADOW=2816;
    static void stamp(byte[] tex,int x,int z,double y,int h) {
        double u=(x+y/.9)*1.25+.5,v=(z+196-y*.625/.9)*1.25+.5;
        int endU=(int)(u+1.25),endV=(int)(v+1.25);
        for(int j=(int)v;j<endV;j++)for(int i=(int)u;i<endU;i++){
            int index=j*SHADOW+i;
            if((tex[index]&255)<h)tex[index]=(byte)h;
        }
    }
    static byte[] project(Region r) {
        byte[] tex=new byte[SHADOW*SHADOW];
        for(int z=0;z<Region.DEPTH;z++)for(int x=0;x<Region.WIDTH;x++){
            int top=r.h(x,z);
            for(int y=top-1;y>=0;y--){
                int b=r.at(x,y,z),kind=Materials.kind(b);
                int shape=Materials.shape(b);
                if(b==0||kind==Materials.GLASS||kind==Materials.WATER||shape==Materials.THIN||shape==Materials.SHORT)continue;
                if(shape==0&&y+1<top&&Quads.opaque(r.at(x,y+1,z))!=0&&
                    Quads.opaque(r.at(x-1,y,z))!=0&&Quads.opaque(r.at(x,y,z+1))!=0)continue;
                int h=Math.min(y+1,255);
                double upper=shape==Materials.HALF?.5:shape==Materials.LOWER?.125:1.;
                stamp(tex,x,z,y+upper,h);
                if(upper==1. && shape!=Materials.PANEL && shape!=Materials.UPPER) stamp(tex,x,z,y+.5,h);
                if(shape!=Materials.UPPER&&shape!=Materials.PANEL)stamp(tex,x,z,y,y);
            }
        }
        return tex;
    }
    static byte[] compress(byte[] tex) throws IOException {
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        try(var gz=new java.util.zip.GZIPOutputStream(buf)){gz.write(tex);}
        return buf.toByteArray();
    }
    static double sun(byte[] depth,int x,int z,int h){
        double u=(x+.5+h/.9)*1.25-.5,v=(z+196.5-h*.625/.9)*1.25-.5;
        int i=(int)u,j=(int)v;
        double shadow=0;
        for(int a=0;a<2;a++)for(int b=0;b<2;b++){
            int occ=(depth[(j+b)*SHADOW+i+a]&255)-h;
            if(occ<=0)continue;
            double w=(a==1?u-i:1-u+i)*(b==1?v-j:1-v+j);
            shadow+=w*(occ==1?.32:occ==2?.86:1.);
        }
        return shadow;
    }
    static int color(Region r,byte[] depth,int x,int z){
        int id=x+z*Region.WIDTH,h=r.height[id],b=r.tops[id],k=Materials.kind(b);
        if(h==0)return 0;
        double ambient=0;
        for(int i=0;i<8;i++){
            int a=DX[i],d=DZ[i];
            int near=r.h(x+a,z+d)-h,mid=r.h(x+3*a,z+3*d)-h,far=r.h(x+9*a,z+9*d)-h;
            ambient+=Math.min(1,Math.max(0,near)*.65+Math.max(0,mid)*.18+Math.max(0,far)*.035);
        }
        double shadow=sun(depth,x,z,h);
        double light=(.975-.029*ambient)*(1.-.408*shadow);
        int c=Materials.rgb(b);
        if(k==Materials.LEAF){
            int slope=r.h(x-1,z+1)-r.h(x+1,z-1);
            light+=Math.max(-.08,Math.min(.11,-.027*slope))+(hash(x,z)/65535.0-.5)*.15;
        }
        if(k==Materials.GRASS) light+=((hash(x>>3,z>>3)/65535.0-.5)*.045);
        if(k==Materials.WATER){
            int d=1;
            while(d<7&&Materials.kind(r.at(x,h-1-d,z))==Materials.WATER)d++;
            c=Materials.mix(0x37789c,0x183e79,Math.min(256,d*41));
        }
        if(k==Materials.GLASS&&Materials.shape(b)!=Materials.PANE_X&&Materials.shape(b)!=Materials.PANE_Z){
            int below=r.at(x,h-2,z); if(below!=0)c=Materials.mix(c,below,63);
        }
        if(k==Materials.GLOW)return 0xff000000|c;
        c=Materials.tint(c,light);
        int red=c>>16,green=c>>8&255,blue=c&255;
        return 0xff000000|Math.min(255,(int)(red*(1.028-shadow*.10)))<<16|green<<8|
            Math.min(255,(int)(blue*(.963+shadow*.20)));
    }
    static BufferedImage bake(Region r,byte[] depth,short[] measured) {
        BufferedImage img=new BufferedImage(SIZE,SIZE,BufferedImage.TYPE_INT_ARGB);
        int[] row=new int[Region.WIDTH];
        for(int z=0;z<Region.DEPTH;z++){
            for(int x=0;x<row.length;x++){
                int code=measured[z*row.length+x]&65535;
                int c=code!=0&&r.h(x,z)>0?Photo.rgb(code):color(r,depth,x,z);
                if(code!=0&&x>1130&&r.h(x,z)==5&&Materials.kind(r.top(x,z))==Materials.WATER){
                    // Main river. The location of specular highlights in a vertical
                    // exposure depends on its camera centre, not on the river bed.
                    // Use a river-wide measured baseline and only retain local ripple
                    // contrast. Ponds and the lit fountain have different depths.
                    int v=((c>>16&255)+2*(c>>8&255)+(c&255))/4;
                    int delta=(int)(Math.max(-24,Math.min(24,v-106))*.16)
                            +(hash(x,z)%5)-2;
                    c=0xff000000|((93+delta)<<16)|((106+delta)<<8)|(109+delta);
                }
                row[x]=c;
            }
            img.setRGB(0,z,row.length,1,row,0,row.length);
        }
        return indexed(img);
    }
    // Neutral overhead albedo for the two simplified LODs. The photographic
    // surface has directional shadows baked into it, even in full daylight.
    static BufferedImage vanilla(Region r,Swatches sheet) {
        int[] means=new int[1024];
        for(int slot=sheet.loaded.nextSetBit(0);slot>=0;slot=sheet.loaded.nextSetBit(slot+1)){
            int source=Swatches.plants.get(slot)?slot+Swatches.VARIANT:slot;
            int rgb=0;
            for(int channel=0;channel<3;channel++){
                int sum=0;
                for(int j=0;j<16;j++)for(int i=0;i<16;i++){
                    int p=Swatches.offset(source,i,j);
                    sum+=sheet.pixels[p+channel]&255;
                }
                rgb=(rgb<<8)|((sum+128)/256);
            }
            means[slot]=rgb;
        }
        BufferedImage img=new BufferedImage(SIZE,SIZE,BufferedImage.TYPE_INT_ARGB);
        for(int z=0;z<Region.DEPTH;z++)for(int x=0;x<Region.WIDTH;x++){
            int h=r.h(x,z);
            if(h==0)continue;
            int b=r.top(x,z),style=r.textureAt(x,h-1,z,0),slot=style&1023;
            int c=sheet.loaded.get(slot)&&((style&Texels.TINT)==0||Swatches.plants.get(slot))?means[slot]:Materials.rgb(b);
            // Short-range contact occlusion only. Keep roofs at full daylight.
            int edges=0;
            for(int i=0;i<8;i+=2)if(r.h(x+DX[i],z+DZ[i])>h)edges++;
            if(Materials.kind(b)!=Materials.GLOW)c=Materials.tint(c,1.-.055*edges);
            img.setRGB(x,z,0xff000000|c);
        }
        return indexed(img);
    }
    // Quantize by color frequency with channel weighting. Keep thin white lines and infrequent hues.
    static BufferedImage indexed(BufferedImage img){
        int[] pixels=((DataBufferInt)img.getRaster().getDataBuffer()).getData();
        Map<Integer,Integer> counts=new TreeMap<>();
        for(int c:pixels)if(c!=0)counts.merge(c,1,Integer::sum);
        class Group {
            final Integer[] colors;
            int channel;
            double weight;
            Group(Integer[] colors){
                this.colors=colors;
                if(colors.length==1)return;
                int count=0;
                for(int c:colors)count+=counts.get(c);
                for(int shift:new int[]{16,8,0}){
                    int lo=255,hi=0;
                    for(int c:colors){int v=c>>>shift&255;lo=Math.min(lo,v);hi=Math.max(hi,v);}
                    double score=(hi-lo)*Math.pow(count,.175)*(shift==8?1.15:1);
                    if(score>weight){weight=score;channel=shift;}
                }
            }
        }
        List<Group> groups=new ArrayList<>();
        groups.add(new Group(counts.keySet().toArray(Integer[]::new)));
        while(groups.size()<255){
            Group g=Collections.max(groups,Comparator.comparingDouble(e->e.weight));
            if(g.weight==0)break;
            groups.remove(g);
            Arrays.sort(g.colors,Comparator.comparingInt(c->c>>>g.channel&255));
            int h=((g.colors[0]>>>g.channel&255)+(g.colors[g.colors.length-1]>>>g.channel&255))/2;
            int m=1;while(m<g.colors.length-1&&(g.colors[m]>>>g.channel&255)<=h)m++;
            groups.add(new Group(Arrays.copyOfRange(g.colors,0,m)));
            groups.add(new Group(Arrays.copyOfRange(g.colors,m,g.colors.length)));
        }
        int[] table=new int[256];
        int idx=1;
        for(Group g:groups){
            long r=0,a=0,b=0,total=0;
            for(int c:g.colors){
                int f=counts.put(c,idx);total+=f;
                r+=(c>>>16&255)*f;a+=(c>>>8&255)*f;b+=(c&255)*f;
            }
            table[idx++]=0xff000000|(int)(r/total)<<16|(int)(a/total)<<8|(int)(b/total);
        }
        var result=new BufferedImage(SIZE,SIZE,BufferedImage.TYPE_BYTE_INDEXED,
            new IndexColorModel(8,256,table,0,true,0,DataBuffer.TYPE_BYTE));
        byte[] p=((DataBufferByte)result.getRaster().getDataBuffer()).getData();
        for(int i=0;i<p.length;i++)if(pixels[i]!=0)p[i]=(byte)(int)counts.get(pixels[i]);
        return result;
    }
    static byte[] encode(BufferedImage img) throws IOException{
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        if(!ImageIO.write(img,"png",buf))throw new IOException("PNG encoder missing");
        return buf.toByteArray();
    }
}
