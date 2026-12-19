import java.util.*;
import java.util.regex.*;
import java.util.zip.GZIPInputStream;
import java.io.*;
import java.nio.file.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import static java.nio.charset.StandardCharsets.UTF_8;

/**
 * Read a local BlueMap FILE render, never a game download. Bake only the
 * campus face samples needed by the material table. For cutout texels with
 * zero coverage use the face mean, so a distant mip never develops black edges.
 * Source PNGs, the rest of the pack and JSON do not enter the web directory.
 */
final class Swatches {
    static final int WIDTH=512, TILE=16;
    static final int MAX_JSON=32*1024*1024;
    static final Pattern NAME=Pattern.compile("\"resourcePath\"\\s*:\\s*\"minecraft:block/([a-z0-9_]+)\"");
    static final Pattern DATA=Pattern.compile("\"texture\"\\s*:\\s*\"data:image/png;base64,([A-Za-z0-9+/=]++)\"");
    final byte[] pixels=new byte[WIDTH*WIDTH*4];
    final BitSet loaded=new BitSet();
    void paint(int slot,BufferedImage image) {
        String name=Texels.names.get(slot);
        int[] rgb;
        if(image.getWidth()==32&&name.endsWith("_sign")){
            // 26.2 uses small subregions of a 32-pixel sheet for the board.
            // Keep the original grain at native pitch and extend only its edge.
            boolean hanging=name.endsWith("_hanging_sign");
            int width=hanging?14:24,height=hanging?10:12;
            rgb=new int[TILE*TILE];
            for(int y=0;y<TILE;y++)for(int x=0;x<TILE;x++){
                int u=Math.max(0,Math.min(width-1,x+(width-16)/2));
                int v=Math.max(0,Math.min(height-1,y+(height-16)/2));
                rgb[y*TILE+x]=image.getRGB((hanging?18:0)+u,16+v);
            }
        }else rgb=image.getRGB(0,0,TILE,TILE,null,0,TILE);
        int r=0,g=0,b=0,n=0;
        for(int c:rgb)if((c>>>24)!=0){
            r+=(c>>>16)&255;g+=(c>>>8)&255;b+=c&255;n++;
        }
        if(n==0)return;
        int mean=(((r+n/2)/n)<<16)|(((g+n/2)/n)<<8)|((b+n/2)/n);
        for(int y=0;y<TILE;y++)for(int x=0;x<TILE;x++){
            int c=rgb[y*TILE+x];
            if((c>>>24)==0)c=mean;
            int i=4*((slot/32*TILE+y)*WIDTH+slot%32*TILE+x);
            pixels[i]=(byte)(c>>>16);
            pixels[i+1]=(byte)(c>>>8);
            pixels[i+2]=(byte)c;
            pixels[i+3]=(byte)(c>>>24);
        }
        loaded.set(slot);
    }
    byte[] read(Path input)throws IOException{
        byte[] raw;
        try(InputStream stream=Files.newInputStream(input);
            InputStream in=input.toString().endsWith(".gz")?new GZIPInputStream(stream):stream){
            raw=in.readNBytes(MAX_JSON+1);
        }
        if(raw.length>MAX_JSON)throw new IOException("Oversized BlueMap texture table");
        // BlueMap can JSON-escape '=' padding and '/' in base64. Animated
        // records may contain nested objects after the image.
        String json=new String(raw,UTF_8).trim().replace("\\u003d","=").replace("\\u003D","=").replace("\\/","/");
        if(!json.startsWith("[")||!json.endsWith("]"))throw new IOException("Incomplete BlueMap textures");
        Matcher key=NAME.matcher(json);
        Matcher value=DATA.matcher(json);
        while(key.find()){
            Integer slot=Texels.ids.get(key.group(1));
            if(slot==null||loaded.get(slot))continue;
            int next=json.indexOf("\"resourcePath\"",key.end());
            value.region(key.end(),next<0?json.length():next);
            if(!value.find()||value.end(1)-value.start(1)>262144)continue;
            byte[] buf;
            try{buf=Base64.getDecoder().decode(value.group(1));}
            catch(IllegalArgumentException bad){throw new IOException("Invalid local texture",bad);}
            // No resampling of HD packs. For animations the first full frame
            // is appropriate for a static daylight map.
            if(buf.length<24 || !Arrays.equals(buf,0,8,new byte[]{-119,80,78,71,13,10,26,10},0,8))continue;
            var head=java.nio.ByteBuffer.wrap(buf);
            int w=head.getInt(16),h=head.getInt(20);
            boolean sheet=w==32&&h==32&&(key.group(1).endsWith("_shelf")||key.group(1).endsWith("_sign"));
            if(!sheet&&(w!=TILE||h<TILE||h%TILE!=0||h>4096))continue;
            try(var png=new javax.imageio.stream.MemoryCacheImageInputStream(new ByteArrayInputStream(buf))){
                var reader=ImageIO.getImageReadersByFormatName("png").next();
                try{reader.setInput(png);paint(slot,reader.read(0));}
                finally{reader.dispose();}
            }
        }
        if(loaded.isEmpty())throw new IOException("No 16x16 BlueMap textures found");
        System.out.printf(Locale.ROOT,"Sampled %d/%d block surfaces at 16x16%n",loaded.cardinality(),Texels.ids.size());
        return Surface.compress(pixels);
    }
}
