import java.io.*;
import java.util.*;
import static java.lang.Math.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Fixed solar time, square field of view. Choose only frames the projector will use. */
final class Survey {
    record Area(int id,int x,int z,int w,int d,int h,String key) {
        boolean detailed(){return detail(id);}
    }
    static boolean detail(int id){
        int col=id%Atlas.NX,row=id/Atlas.NX;
        return col>=3&&col<=8&&row>=3&&row<=11;
    }
    static String num(int i){return String.format(Locale.ROOT,"%03d",i);}
    static final class Eye {
        final String name;
        final double x,y,z,yaw,pitch,tanHalf;
        final int fov;
        final double[] v;
        Eye(String name,double x,double y,double z,double yaw,double pitch,int fov){
            if(!name.matches("[a-z0-9_-]+")||fov<30||fov>105||abs(pitch)>90||
                    !Double.isFinite(x+y+z+yaw+pitch))throw new IllegalArgumentException("Bad survey point");
            this.name=name;this.x=x;this.y=y;this.z=z;this.yaw=yaw;this.pitch=pitch;this.fov=fov;
            tanHalf=tan(toRadians(fov)*.5);
            double a=toRadians(yaw),b=toRadians(pitch);
            v=new double[]{-cos(a),-sin(a)*sin(b),sin(a)*cos(b),0,0,cos(b),sin(b),0,
                           -sin(a),cos(a)*sin(b),-cos(a)*cos(b)};
        }
        double distance(double u,double b,double w){
            return -((u-x)*v[2]+(b-y)*v[6]+(w-z)*v[10]);
        }
        boolean sees(double u,double b,double w,double r){
            double d=distance(u,b,w);
            if(d< -r)return false;
            double limit=d*tanHalf+r*sqrt(1+tanHalf*tanHalf);
            return abs((u-x)*v[0]+(w-z)*v[8])<limit&&
                   abs((u-x)*v[1]+(b-y)*v[5]+(w-z)*v[9])<limit;
        }
        String line(){return name+" "+x+" "+y+" "+z+" "+yaw+" "+pitch+" "+fov;}
        double score(Area t){
            double cx=t.x+t.w*.5,cz=t.z+t.d*.5,cy=Region.Y+t.h*.48;
            double r=sqrt(t.w*t.w+t.d*t.d+t.h*t.h)*.51,dist=hypot(x-cx,z-cz);
            if(dist>=r+97||!sees(cx,cy,cz,r))return 0;
            double forward=distance(cx,cy,cz),overlap=sees(cx,cy,cz,r*.61)?1:.25;
            return overlap*(name.startsWith("ref-")||name.equals("front")?2:1)*
                    max(.25,min(1.,(forward+r)/(dist+45)))/(dist+34);
        }
    }
    final List<Eye> side=new ArrayList<>(),down=new ArrayList<>();
    final Map<Integer,List<Eye>> main=new HashMap<>();
    Survey(Area[] all)throws IOException{
        for(Area t:all){
            double x=t.x+t.w/2.,z=t.z+t.d/2.;
            int floor=Region.Y+max(7,min(76,t.h)),y=max(12,min(60,floor+36));
            String n="-"+num(t.id);
            var shots=List.of(new Eye("top"+n,x,floor+99,z,180,90,81),
                new Eye("s"+n,x,y,z+88,180,34,76),new Eye("w"+n,x-88,y,z,-90,34,76),
                new Eye("n"+n,x,y,z-88,0,34,76),new Eye("e"+n,x+88,y,z,90,34,76));
            main.put(t.id,shots);
            side.addAll(shots.subList(1,5));
        }
        for(int i=0;i<19;i++)for(int j=0;j<13;j++){
            int x=964+52*j,z=-2070+52*i;
            if(z< -1710&&x>1180&&x<1430)continue;
            for(int k=0;k<4;k++)side.add(new Eye("inner-"+i+"-"+j+"-"+k,x,-18,z,
                k*90+(((i+j)&1)>0?12:-12),30,79));
        }
        for(int j=6;j<24;j++)for(int i=6;i<18;i++){
            down.add(new Eye("down-"+i+"-"+j,Region.X+i*64+32,30,Region.Z+j*64+32,180,90,88));
        }
        try(InputStream stream=Survey.class.getResourceAsStream("/landmarks.txt")){
            if(stream==null)throw new IOException("Missing campus survey points");
            for(String line:new String(stream.readAllBytes(),UTF_8).lines().toList()){
                if(line.isBlank())continue;
                var p=line.split("\\s+");
                side.add(new Eye(p[0],Double.parseDouble(p[1]),Double.parseDouble(p[2]),
                    Double.parseDouble(p[3]),Double.parseDouble(p[4]),Double.parseDouble(p[5]),Integer.parseInt(p[6])));
            }
        }
    }
    record Ranked(Eye eye,double score){}
    record Selection(Area area,List<Eye> views,List<Eye> vertical){}
    Selection select(Area target){
        var views=new ArrayList<>(main.get(target.id));
        List<Ranked> extras=new ArrayList<>();
        for(var s:side){
            if(views.contains(s))continue;
            double score=s.score(target);
            if(score>0)extras.add(new Ranked(s,score));
        }
        extras.sort(Comparator.comparingDouble(Ranked::score).reversed().thenComparing(v->v.eye.name));
        for(int i=0;i<min(42,extras.size());i++)views.add(extras.get(i).eye);
        var vertical=down.stream().filter(s->abs(s.x-target.x-target.w*.5)<=target.w*.5+92&&
                abs(s.z-target.z-target.d*.5)<=target.d*.5+92).toList();
        return new Selection(target,views,vertical);
    }
    // Keep neighbouring cameras together to avoid reloading chunks. Shared
    // sources in adjacent tiles are rendered once, even for different LODs.
    static List<Eye> sequence(Collection<Selection> selected){
        var unique=new LinkedHashSet<Eye>();
        for(var s:selected){unique.addAll(s.views);unique.addAll(s.vertical);}
        var result=new ArrayList<Eye>();
        double x=1273,z=-1135;
        while(!unique.isEmpty()){
            Eye next=null;
            double best=Double.MAX_VALUE;
            for(var v:unique){
                double score=hypot(x-v.x,z-v.z);
                if(score<best){next=v;best=score;}
            }
            unique.remove(next);result.add(next);x=next.x;z=next.z;
        }
        return result;
    }
}
