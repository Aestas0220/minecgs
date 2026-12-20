import java.io.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** A separate, read-only Anvil watcher. Only the appearance of the three
 * display types inside Atlas bounds is public. No general NBT serialization. */
public final class Displays {
    static final Set<String> FIELDS=Set.of("Entities","Passengers","id","Pos","Rotation","transformation",
        "scale","translation","left_rotation","right_rotation","axis","angle","billboard","brightness","block","sky",
        "block_state","Name","Properties","type","half","facing","east","west","north","south","open",
        "item","item_display","text","extra","color","bold","italic","line_width","alignment","background","text_opacity","shadow");
    static Object read(DataInputStream in,int tag,int depth)throws IOException{
        if(depth>32)throw new IOException("Display nesting");
        switch(tag){
            case 1:return in.readByte();
            case 2:return in.readShort();
            case 3:return in.readInt();
            case 4:return in.readLong();
            case 5:return in.readFloat();
            case 6:return in.readDouble();
            case 8:return in.readUTF();
            case 9:{
                int type=in.readUnsignedByte(),n=Region.length(in,1);
                if(n>65536)throw new IOException("Display list size");
                var a=new ArrayList<>();
                for(int i=0;i<n;i++)a.add(read(in,type,depth+1));
                return a;
            }
            case 10:{
                var m=new HashMap<String,Object>();
                for(int t;(t=in.readUnsignedByte())!=0;){
                    String key=in.readUTF();
                    if(FIELDS.contains(key))m.put(key,read(in,t,depth+1));
                    else Region.skip(in,t,depth+1);
                }
                return m;
            }
            default:Region.skip(in,tag,depth);return null;
        }
    }
    static Map<?,?> map(Object o){return o instanceof Map<?,?> m?m:Map.of();}
    static List<?> list(Object o){return o instanceof List<?> l?l:List.of();}
    static String str(Object o){return o instanceof String s?s:"";}
    static int num(Object o,int fallback){return o instanceof Number n?n.intValue():fallback;}
    static String quote(String text){
        var b=new StringBuilder("\"");
        for(char c:text.toCharArray()){
            if(c=='"'||c=='\\')b.append('\\');
            if(c=='\n')b.append("\\n");else if(c>=32)b.append(c);
        }
        return b.append('"').toString();
    }
    static double[] vec(Object o,double... defaults){
        var l=list(o);
        if(l.size()!=defaults.length)return defaults;
        for(int i=0;i<l.size();i++){
            if(!(l.get(i) instanceof Number n)||!Double.isFinite(n.doubleValue())||Math.abs(n.doubleValue())>32768)
                throw new IllegalArgumentException("Invalid component");
            defaults[i]=n.doubleValue();
        }
        return defaults;
    }
    static String rotation(Object o){
        if(map(o).get("angle") instanceof Number a){
            double[] v=vec(map(o).get("axis"),0,1,0);
            double t=a.doubleValue()/2;
            if(!Double.isFinite(t))throw new IllegalArgumentException();
            return Arrays.toString(new double[]{v[0]*Math.sin(t),v[1]*Math.sin(t),v[2]*Math.sin(t),Math.cos(t)});
        }
        return Arrays.toString(vec(o,0,0,0,1));
    }
    static String transform(Object o){
        if(list(o).size()==16)return Arrays.toString(vec(o,new double[16]));
        var m=map(o);
        return "["+Arrays.toString(vec(m.get("translation"),0,0,0))+","+rotation(m.get("left_rotation"))+","+
            Arrays.toString(vec(m.get("scale"),1,1,1))+","+rotation(m.get("right_rotation"))+"]";
    }
    static void text(Object o,List<String> runs,String color,int bold,int italic){
        if(runs.size()>256)return;
        if(o instanceof String s){
            runs.add("["+quote(s.substring(0,Math.min(2048,s.length())))+","+quote(color)+","+bold+","+italic+"]");
        }else if(o instanceof List<?> l){
            for(Object child:l)text(child,runs,color,bold,italic);
        }else if(o instanceof Map<?,?> m){
            String c=str(m.get("color"));
            if(c.matches("#[0-9a-fA-F]{6}|[a-z_]{1,20}"))color=c;
            bold=num(m.get("bold"),bold);italic=num(m.get("italic"),italic);
            text(m.get("text"),runs,color,bold,italic);
            text(m.get("extra"),runs,color,bold,italic);
        }
    }
    static String display(Map<?,?> m){
        String type=str(m.get("id")).replaceFirst("^minecraft:","");
        if(!Set.of("block_display","item_display","text_display").contains(type))return null;
        double[] p=vec(m.get("Pos"),0,0,0);
        p[0]-=Region.X;p[1]-=Region.Y;p[2]-=Region.Z;
        if(p[0]<0||p[0]>=Region.WIDTH||p[2]<0||p[2]>=Region.DEPTH||p[1]<0||p[1]>=Region.HEIGHT)return null;
        var light=map(m.get("brightness"));
        String b=str(m.get("billboard"));
        String head="["+quote(type.substring(0,1))+","+Arrays.toString(p)+","+Arrays.toString(vec(m.get("Rotation"),0,0))
            +","+transform(m.get("transformation"))+","+quote(Set.of("vertical","horizontal","center").contains(b)?b:"fixed")
            +","+Math.max(num(light.get("block"),0),num(light.get("sky"),0))+",";
        if(type.equals("text_display")){
            var runs=new ArrayList<String>();
            text(m.get("text"),runs,"white",0,0);
            String align=str(m.get("alignment"));
            return head+"["+String.join(",",runs)+"],"+num(m.get("background"),0x40000000)+","+
                (num(m.get("text_opacity"),255)&255)+","+num(m.get("line_width"),200)+","+
                quote(Set.of("left","right").contains(align)?align:"center")+","+num(m.get("shadow"),0)+"]";
        }
        var block=map(m.get("block_state"));
        String name=str(type.equals("item_display")?map(m.get("item")).get("id"):block.get("Name")).replaceFirst("^minecraft:","");
        if(!name.matches("[a-z0-9_]{1,80}")||name.equals("air"))return null;
        var props=new TreeMap<String,String>();
        map(block.get("Properties")).forEach((k,v)->props.put(str(k),str(v)));
        int mat=Materials.of(name,props);
        String mode=str(m.get("item_display"));
        return head+quote(name)+","+mat+","+Arrays.toString(Texels.select(name,props))+","+
            quote(mode.matches("[a-z_]{1,24}")?mode:"none")+"]";
    }
    static void collect(Object entities,List<String> out)throws IOException{
        for(var o:list(entities)){
            var m=map(o);
            try{
                String s=display(m);
                if(s!=null)out.add(s);
            }catch(IllegalArgumentException invalid){System.err.println("Skipped malformed display");}
            if(out.size()>50000)throw new IOException("Display limit");
            collect(m.get("Passengers"),out);
        }
    }
    static void scan(byte[] data,List<String> out)throws IOException{
        if(data.length==0)return;
        if(data.length<8192)throw new IOException("Partial header");
        var buf=java.nio.ByteBuffer.wrap(data);
        for(int i=0;i<4096;i+=4){
            int addr=buf.getInt(i);
            if(addr==0)continue;
            long off=(addr>>>8)*4096L;
            if(off<8192||off+5>data.length)throw new IOException("Partial sector");
            int start=(int)off,len=buf.getInt(start);
            if(len<2||len>(addr&255)*4096-4||off+4+len>data.length)throw new IOException("Partial chunk");
            var raw=new ByteArrayInputStream(data,start+5,len-1);
            try(InputStream z=switch(data[start+4]){
                case 1->new GZIPInputStream(raw);case 2->new InflaterInputStream(raw);case 3->raw;
                default->throw new IOException("Unsupported Anvil codec");
            }){
                byte[] bytes=z.readNBytes(Region.MAX_CHUNK+1);
                if(bytes.length>Region.MAX_CHUNK)throw new IOException("Entity chunk too large");
                var in=new DataInputStream(new ByteArrayInputStream(bytes));
                if(in.readUnsignedByte()!=10)throw new IOException("Expected entity compound");
                in.readUTF();
                collect(map(read(in,10,0)).get("Entities"),out);
            }
        }
    }
    static Map<Path,Atlas.Stamp> sources(Path dir)throws IOException{
        var result=new LinkedHashMap<Path,Atlas.Stamp>();
        if(!Files.isDirectory(dir))throw new IOException("Missing overworld entities");
        for(int z=Region.Z>>9;z<=(Region.Z+Region.DEPTH-1)>>9;z++)
            for(int x=Region.X>>9;x<=(Region.X+Region.WIDTH-1)>>9;x++){
                Path f=dir.resolve("r."+x+"."+z+".mca");
                if(Files.isRegularFile(f,LinkOption.NOFOLLOW_LINKS))result.put(f,Atlas.stamp(f));
            }
        return result;
    }
    static void watch(Path src,Path output,boolean once)throws Exception{
        Map<Path,Atlas.Stamp> prev=null;
        Path index=output.resolve("displays.json");
        do{
            try{
                var files=sources(src);
                if(!files.equals(prev)||!Files.exists(index)){
                    var rows=new ArrayList<String>();
                    for(var entry:files.entrySet()){
                        if(entry.getValue().size()>64*1024*1024)throw new IOException("Entity region too large");
                        scan(Files.readAllBytes(entry.getKey()),rows);
                    }
                    if(!files.equals(sources(src)))throw new IOException("Entities changed during read");
                    Collections.sort(rows);
                    byte[] data=("["+String.join(",\n",rows)+"]\n").getBytes(UTF_8);
                    if(data.length>12*1024*1024)throw new IOException("Display layer too large");
                    if(!Files.exists(index)||!Arrays.equals(data,Files.readAllBytes(index))){
                        Atlas.atomic(index,data);
                        System.out.println("Published "+rows.size()+" display entities, "+data.length+" bytes");
                    }
                    prev=files;
                }
            }catch(IOException e){if(once)throw e;System.err.println("Retained display layer: "+e.getMessage());}
            if(once)return;
            Thread.sleep(15000);
        }while(!Thread.currentThread().isInterrupted());
    }
    public static void main(String[] args)throws Exception{
        Path src=Path.of(args[0]).toRealPath(),out=Path.of(args[1]).toRealPath();
        if(out.startsWith(src)||src.startsWith(out))throw new IOException("Unsafe output");
        try(var ch=FileChannel.open(out.resolve(".displays.lock"),StandardOpenOption.WRITE,StandardOpenOption.CREATE);
            var lock=ch.tryLock()){
            if(lock!=null)watch(src,out,args.length>2&&args[2].equals("--once"));
        }
    }
}
