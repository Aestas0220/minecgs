import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.zip.GZIPInputStream;

/**
 * Optional, private camera cache. Keys are over the exact, uncompressed
 * positions, winding, colors and vertex occlusion of all three meshes.
 * No camera render is ever reattached to a different set of quads.
 */
final class Photo {
    final short[] top;
    final short[][] faces;
    private Photo(short[] top,short[][] faces){this.top=top;this.faces=faces;}
    static MessageDigest digest(){
        try{return MessageDigest.getInstance("SHA-256");}
        catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
    static byte[] signature(Quads... levels){
        MessageDigest md=digest();
        for(var mesh:levels)md.update(mesh.buf.toByteArray());
        return md.digest();
    }
    static String name(int id){return String.format(Locale.ROOT,"%03d.photo",id);}
    static String page(int id){return String.format(Locale.ROOT,"%03d.relief",id);}
    static String stamp(int id){return String.format(Locale.ROOT,"%03d.state",id);}
    static String snapshot(Region world,int x,int z,int w,int d){
        // One extra chunk on every side covers block light crossing tile edges.
        var md=digest();
        byte[] data=new byte[((Region.HEIGHT+15)>>4)*8];
        var buf=ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN).asLongBuffer();
        for(int j=Math.max(0,(z>>4)-1);j<=Math.min(Region.CZ-1,(z+d)>>4);j++)
            for(int i=Math.max(0,(x>>4)-1);i<=Math.min(Region.CX-1,(x+w)>>4);i++){
                var chunk=world.chunks[j*Region.CX+i];
                if(chunk==null)Arrays.fill(data,(byte)0);
                else buf.rewind().put(chunk.states);
                md.update(data);
            }
        return HexFormat.of().formatHex(md.digest(),0,16);
    }
    // A UV page is meaningful only for this exact photo pass. Loading an
    // earlier page over a subsequently edited wall would retain stale pixels.
    static byte[] details(Path dir,int id,int count){
        try{
            Path f=dir.resolve(page(id));
            if(!Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS)||Files.size(f)>12*1024*1024)return null;
            byte[] all=Files.readAllBytes(f);
            if(all.length<96||all[0]!='U'||all[1]!='V'||all[2]!='0'||all[3]!='1')
                throw new IOException("Bad UV page");
            if(!Arrays.equals(digest().digest(Files.readAllBytes(dir.resolve(name(id)))),Arrays.copyOfRange(all,4,36)))return null;
            byte[] data=Arrays.copyOfRange(all,68,all.length);
            if(!Arrays.equals(digest().digest(data),Arrays.copyOfRange(all,36,68)))throw new IOException("Invalid UV checksum");
            var h=ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
            if(h.getInt()!=count||h.getInt()>data.length-32||h.getInt()!=2048||h.getInt()>2048)
                throw new IOException("Mismatched UV extent");
            return data;
        }catch(IOException ex){
            System.err.println("Detail page "+id+" skipped. "+ex.getMessage());
            return null;
        }
    }
    static Photo read(Path dir,int id,String snapshot,int area,Quads... levels){
        Path file=dir.resolve(name(id));
        Path state=dir.resolve(stamp(id));
        if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)||!Files.isRegularFile(state,LinkOption.NOFOLLOW_LINKS))return null;
        try{
            if(Files.size(state)>128||Files.size(file)>16*1024*1024)return null;
            byte[] source=Files.readAllBytes(file);
            if(!Files.readString(state).strip().equals(snapshot+" "+HexFormat.of().formatHex(digest().digest(source))))return null;
            try(var gz=new GZIPInputStream(new ByteArrayInputStream(source))){
            int len=36+2*area;
            for(Quads mesh:levels)len+=2*mesh.count;
            byte[] data=gz.readNBytes(len+32);
            if(data.length!=len+32||gz.read()!=-1||data[0]!='S'||data[1]!='E'||data[2]!='U'||data[3]!='1')
                throw new IOException("Incomplete radiance file");
            var md=digest();
            md.update(data,0,len);
            if(!Arrays.equals(md.digest(),Arrays.copyOfRange(data,len,len+32)))throw new IOException("Bad camera checksum");
            if(!Arrays.equals(signature(levels),Arrays.copyOfRange(data,4,36)))return null;
            ShortBuffer plane=ByteBuffer.wrap(data,36,len-36).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
            short[] top=new short[area];plane.get(top);
            short[][] faces=new short[levels.length][];
            for(int i=0;i<levels.length;i++)plane.get(faces[i]=new short[levels[i].count]);
            return new Photo(top,faces);
            }
        }catch(IOException ex){
            System.err.println("Camera sample "+id+" skipped. "+ex.getMessage());
            return null;
        }
    }
    static int rgb(int code){
        int r=(code>>>11)&31,g=(code>>>5)&63,b=code&31;
        return 0xff000000|((r<<3|r>>2)<<16)|((g<<2|g>>4)<<8)|(b<<3|b>>2);
    }
}
