import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import static java.nio.charset.StandardCharsets.US_ASCII;

/**
 * Additional dependencies for camera samples. Photo.snapshot accounts for
 * the local mesh, invisible lights and a one-chunk halo. Taller occluders
 * cast shadows farther than that, sometimes across an Anvil region boundary.
 */
final class Sunlight {
    // The fixed SEUS survey at 8350 ticks, solar path tilted -40 degrees.
    // East / north displacement per block of height is about .646 / .839.
    // Enclose it in a small cone plus 3 blocks for filtering at grazing edges.
    static final double EAST_MIN=.59,EAST_MAX=.70,NORTH_MIN=.78,NORTH_MAX=.90;
    static final int PAD=3, TILE=Atlas.TILE, HALO=16;

    static String[] footprints(Region world)throws InterruptedIOException{
        var hashes=new MessageDigest[Atlas.N];
        Arrays.setAll(hashes,i->Photo.digest());
        for(int z=0;z<Region.DEPTH;z++){
            if((z&63)==0)Atlas.checkpoint();
            for(int x=0;x<Region.WIDTH;x++){
                int h=world.h(x,z);
                if(h*NORTH_MAX+PAD<=HALO)continue;
                int east=Math.min(Atlas.NX-1,(int)(x+EAST_MAX*h+PAD)/TILE);
                int north=Math.max(0,(int)(z-NORTH_MAX*h-PAD)/TILE);
                for(int row=north;row<=Math.min(Atlas.NZ-1,(z+PAD)/TILE);row++){
                    int top=row*TILE,bottom=Math.min(Region.DEPTH,top+TILE);
                    for(int col=Math.max(0,(x-PAD)/TILE);col<=east;col++){
                        int left=col*TILE,right=Math.min(Region.WIDTH,left+TILE);
                        if(x>=left-HALO&&z<bottom+HALO)continue;
                        // Intersect travel intervals in X and Z. A higher
                        // caster can still hit a roof above the ground plane.
                        double enter=Math.max((left-x-PAD)/EAST_MAX,(z-bottom+1-PAD)/NORTH_MAX);
                        double leave=Math.min((right-1-x+PAD)/EAST_MIN,(z-top+PAD)/NORTH_MIN);
                        if(enter>h||enter>leave)continue;
                        var md=hashes[row*Atlas.NX+col];
                        for(int y=(int)Math.ceil(enter)-1;y<h;y++){
                            int b=world.at(x,y,z);
                            if(b==0)continue;
                            int kind=Materials.kind(b);
                            // Encode geometry, not the paint on opaque walls.
                            // Keep leaf cutouts and translucent families distinct.
                            int shape=Materials.shape(b);
                            if(kind==Materials.LEAF)shape|=16;
                            if(kind==Materials.GLASS)shape|=32;
                            if(kind==Materials.WATER)shape|=64;
                            md.update((byte)(x>>8));md.update((byte)x);
                            md.update((byte)(z>>8));md.update((byte)z);
                            md.update((byte)(y>>8));md.update((byte)y);
                            md.update((byte)shape);
                        }
                    }
                }
            }
        }
        String[] out=new String[Atlas.N];
        Arrays.setAll(out,i->HexFormat.of().formatHex(hashes[i].digest(),0,16));
        return out;
    }

    static String[] reference()throws IOException{
        // Freeze the incoming shadows of the original 240 cached captures.
        // Never infer a baseline from the live server at first startup.
        try(var in=Sunlight.class.getResourceAsStream("/sun-baseline.txt")){
            if(in==null)throw new IOException("Missing survey shadow reference");
            var rows=new String(in.readAllBytes(),US_ASCII).lines().toArray(String[]::new);
            if(rows.length!=Atlas.N||Arrays.stream(rows).anyMatch(v->!v.matches("[a-f0-9]{32}")))
                throw new IOException("Invalid survey shadow reference");
            return rows;
        }
    }

    static String[] keys(Region world)throws IOException{
        String[] reference=reference(),keys=footprints(world);
        for(int id=0;id<Atlas.N;id++){
            int x=id%Atlas.NX*TILE,z=id/Atlas.NX*TILE;
            String local=Photo.snapshot(world,x,z,Math.min(Region.WIDTH-x,TILE),Math.min(Region.DEPTH-z,TILE));
            // Reuse legacy stamps only for the matching solar footprint.
            keys[id]=reference[id].equals(keys[id])?local:
                Atlas.hash(("atlas-8350-1 "+local+" "+keys[id]).getBytes(US_ASCII)).substring(0,32);
        }
        return keys;
    }
}
