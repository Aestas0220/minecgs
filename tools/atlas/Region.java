import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

/** Read-only Anvil decoder. Keeps only block states. No world libraries or server mods. */
final class Region {
    static final int X = 480, Z = -2656, WIDTH = 1888, DEPTH = 2016, Y = -64, HEIGHT = 265;
    static final int CX = WIDTH / 16, CZ = DEPTH / 16;
    static final int MAX_CHUNK = 16 * 1024 * 1024;
    static final class Chunk {
        // Digest of the compressed record only. Region offsets and save
        // timestamps can change without a change to this 16x16 chunk.
        byte[] source;
        final int[][] sections = new int[(HEIGHT + 15) >> 4][];
        final Styles[] styles = new Styles[sections.length];
        // Invisible light sources and block properties may share the same mesh.
        final long[] states = new long[sections.length];
        int high;
        int at(int x,int y,int z) {
            if (y < 0 || y > high) return 0;
            int[] s = sections[y>>4];
            if (s == null) return 0;
            return s.length == 1 ? s[0] : s[((y&15)<<8)|((z&15)<<4)|(x&15)];
        }
    }
    final Chunk[] chunks = new Chunk[CX*CZ];
    final int[] height = new int[WIDTH*DEPTH];
    final int[] tops = new int[WIDTH*DEPTH];
    int maxHeight;
    record Material(int color,long key,short[] faces) {}
    // Keep the compact original palette indices. A second unpacked volume
    // would add hundreds of MB for these names alone.
    record Styles(short[][] slots,long[] words,int bits,int per) {
        int get(int cell,int face){
            int i=slots.length==1?0:(int)(words[cell/per]>>>((cell%per)*bits))&((1<<bits)-1);
            return slots[i][face]&65535;
        }
    }
    record Section(int[] blocks,long signature,Styles styles) {}
    final Map<String,Material> colorLookup = new HashMap<>();
    static boolean contains(int x,int z) {
        return x>=0 && z>=0 && x<WIDTH && z<DEPTH;
    }
    int at(int x,int y,int z) {
        if (!contains(x,z) || y<0) return 0;
        Chunk c = chunks[(z>>4)*CX+(x>>4)];
        return c==null ? 0 : c.at(x,y,z);
    }
    int textureAt(int x,int y,int z,int face) {
        if (!contains(x,z)||y<0||y>=HEIGHT) return 0;
        Chunk c=chunks[(z>>4)*CX+(x>>4)];
        Styles styles=c==null?null:c.styles[y>>4];
        return styles==null?0:styles.get(((y&15)<<8)|((z&15)<<4)|(x&15),face);
    }
    int h(int x,int z) {return contains(x,z)?height[z*WIDTH+x]:0;}
    int top(int x,int z) {return contains(x,z)?tops[z*WIDTH+x]:0;}
    void updateHeights(){
        maxHeight=0;
        for(int z=0;z<DEPTH;z++) for(int x=0;x<WIDTH;x++){
            Chunk c=chunks[(z>>4)*CX+(x>>4)];
            int y=c==null?-1:c.high;
            while(y>=0&&at(x,y,z)==0)y--;
            int idx=x+z*WIDTH;
            height[idx]=y+1;
            tops[idx]=at(x,y,z);
            maxHeight=Math.max(maxHeight,y+1);
        }
    }

    // Parse selected NBT subtrees only, including the Minecraft Java modified UTF variant.
    static int length(DataInputStream in,int size) throws IOException {
        int n=in.readInt();
        if(n<0||n>MAX_CHUNK/size) throw new IOException("Invalid NBT array length");
        return n;
    }
    static void skip(DataInputStream in,int type,int depth) throws IOException {
        if(depth>128)throw new IOException("NBT recursion limit");
        switch(type){
            case 1,2,3,4,5,6 -> in.skipNBytes(new int[]{0,1,2,4,8,4,8}[type]);
            case 7,11,12 -> {int unit=type==7?1:type==11?4:8;in.skipNBytes(length(in,unit)*unit);}
            case 8 -> in.skipNBytes(in.readUnsignedShort());
            case 9 -> {int t=in.readUnsignedByte(),n=length(in,1);for(int i=0;i<n;i++)skip(in,t,depth+1);}
            case 10 -> {for(int t;(t=in.readUnsignedByte())!=0;){in.skipNBytes(in.readUnsignedShort());skip(in,t,depth+1);}}
            default -> throw new IOException("Unknown NBT tag "+type);
        }
    }
    Material entry(DataInputStream in) throws IOException {
        String name=null;
        Map<String,String> props=new TreeMap<>();
        for(int t;(t=in.readUnsignedByte())!=0;){
            String k=in.readUTF();
            if(t==8&&k.equals("Name")) name=in.readUTF();
            else if(t==10&&k.equals("Properties")){
                for(int s;(s=in.readUnsignedByte())!=0;){
                    String prop=in.readUTF();
                    if(s==8)props.put(prop,in.readUTF());else skip(in,s,0);
                }
            }else skip(in,t,0);
        }
        if(name==null)throw new IOException("Missing material");
        String key=name+props;
        Material cached=colorLookup.get(key);
        if(cached!=null)return cached;
        long symbol=0;
        if(!name.equals("minecraft:air")){
            for(int i=0;i<key.length();i++)symbol=(symbol^key.charAt(i))*1099511628211L;
        }
        String block=name.replaceFirst("^minecraft:","");
        Material result=new Material(Materials.of(block,props),symbol,Texels.select(block,props));
        colorLookup.put(key,result);
        return result;
    }
    Section blockStates(DataInputStream in) throws IOException {
        int[] palette=null;
        short[][] slots=null;
        long[] keys=null;
        long[] data=null;
        for(int t;(t=in.readUnsignedByte())!=0;){
            String k=in.readUTF();
            if(t==9&&k.equals("palette")){
                if(in.readUnsignedByte()!=10)throw new IOException("Invalid palette tags");
                int n=length(in,1);
                if(n<1||n>4096)throw new IOException("Invalid palette size");
                palette=new int[n];
                slots=new short[n][];
                keys=new long[n];
                for(int i=0;i<n;i++){
                    Material item=entry(in);
                    palette[i]=item.color;
                    slots[i]=item.faces;
                    keys[i]=item.key;
                }
            }else if(t==12&&k.equals("data")){
                int n=length(in,8);
                if(n>4096)throw new IOException("Invalid section");
                data=new long[n]; for(int i=0;i<n;i++)data[i]=in.readLong();
            }else skip(in,t,0);
        }
        if(palette==null)throw new IOException("Missing palette");
        // Hash actual cells, not palette order, stale entries, timestamps or light caches.
        // A missing section and an air-only section both have signature zero.
        long signature=0;
        if(palette.length==1){
            if(keys[0]!=0)for(int i=0;i<4096;i++)signature=(signature^keys[0])*1099511628211L;
            return new Section(palette[0]==0?null:palette,signature,palette[0]==0?null:new Styles(slots,null,0,0));
        }
        int bits=Math.max(4,32-Integer.numberOfLeadingZeros(palette.length-1)),per=64/bits;
        if(data==null||data.length!=(4096+per-1)/per)throw new IOException("Truncated block states");
        int[] blocks=new int[4096];
        for(int i=0;i<4096;i++){
            int id=(int)(data[i/per]>>>((i%per)*bits))&((1<<bits)-1);
            if(id>=palette.length)throw new IOException("Bad palette index");
            blocks[i]=palette[id];
            signature=(signature^keys[id])*1099511628211L;
        }
        return new Section(blocks,signature,new Styles(slots,data,bits,per));
    }
    Chunk chunk(DataInputStream in,int cx,int cz) throws IOException {
        if(in.readUnsignedByte()!=10)throw new IOException("Invalid root");
        in.readUTF();
        int x=Integer.MIN_VALUE,z=x;
        Chunk c=new Chunk();
        boolean decoded=false;
        for(int t;(t=in.readUnsignedByte())!=0;){
            String k=in.readUTF();
            if(t==3&&k.equals("xPos"))x=in.readInt();
            else if(t==3&&k.equals("zPos"))z=in.readInt();
            else if(t==9&&k.equals("sections")){
                int ty=in.readUnsignedByte(),n=length(in,1);
                if((ty!=10&&n>0)||n>512)throw new IOException("Invalid sections");
                for(int j=0;j<n;j++){
                    int y=Integer.MIN_VALUE;
                    Section states=null;
                    for(int s;(s=in.readUnsignedByte())!=0;){
                        String tag=in.readUTF();
                        if(s==1&&tag.equals("Y"))y=in.readByte()-(Y>>4);
                        else if(s==10&&tag.equals("block_states"))states=blockStates(in);
                        else skip(in,s,0);
                    }
                    if(y>=0&&y<c.sections.length&&states!=null){
                        c.states[y]=states.signature;
                        c.sections[y]=states.blocks;
                        c.styles[y]=states.styles;
                        if(states.blocks!=null)c.high=Math.max(c.high,Math.min(HEIGHT-1,16*y+15));
                    }
                }
                decoded=true;
            }else skip(in,t,0);
        }
        if(x!=cx||z!=cz||!decoded)throw new IOException("Incomplete or misplaced chunk "+cx+","+cz);
        return c;
    }
    void load(byte[] data,int rx,int rz) throws IOException {
        var digest=Photo.digest();
        if(data.length<8192)throw new IOException("Region header missing");
        // The game can leave the last sector unpadded while a region is
        // open. Validate the actual chunk records, not unused trailing bytes.
        // Reject an incomplete record even outside the displayed rectangle.
        boolean populated=false;
        for(int i=0;i<4096;i+=4)if(data[i+3]!=0){populated=true;break;}
        if(!populated)throw new IOException("Empty region header");
        for(int j=0;j<32;j++) for(int i=0;i<32;i++){
            int cx=rx*32+i,cz=rz*32+j,u=cx-(X>>4),v=cz-(Z>>4);
            boolean inside=u>=0&&v>=0&&u<CX&&v<CZ;
            int k=(j*32+i)*4;
            int sector=(data[k]&255)<<16|(data[k+1]&255)<<8|(data[k+2]&255);
            if(sector>(data.length-5)/4096)throw new IOException("Sector outside file");
            int offset=sector*4096;
            if(offset==0){
                if(data[k+3]!=0)throw new IOException("Missing region sector");
                if(inside)chunks[v*CX+u]=null;
                continue;
            }
            if(offset<8192||offset>data.length-5)throw new IOException("Sector outside file");
            int size=java.nio.ByteBuffer.wrap(data,offset,4).getInt();
            if(size<2||size>(data[k+3]&255)*4096-4||size>data.length-offset-4)
                throw new IOException("Invalid sector size");
            if(!inside)continue;
            digest.update(data,offset+4,size);
            byte[] source=digest.digest();
            int slot=v*CX+u;
            if(chunks[slot]!=null&&Arrays.equals(source,chunks[slot].source))continue;
            InputStream raw=new ByteArrayInputStream(data,offset+5,size-1);
            try(InputStream decoded=switch(data[offset+4]){
                case 1->new GZIPInputStream(raw);
                case 2->new InflaterInputStream(raw);
                case 3->raw;
                default->throw new IOException("Unsupported Anvil codec (need zlib, gzip or raw)");
            }){
                byte[] bytes=decoded.readNBytes(MAX_CHUNK+1);
                if(bytes.length>MAX_CHUNK)throw new IOException("Chunk too large");
                var decodedChunk=chunk(new DataInputStream(new ByteArrayInputStream(bytes)),cx,cz);
                decodedChunk.source=source;
                chunks[slot]=decodedChunk;
            }
        }
    }
}
