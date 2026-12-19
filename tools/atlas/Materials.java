import java.util.Map;

/** Hand-tuned colors for the campus model. Top byte stores shape and shader family. */
final class Materials {
    static final int SOLID=0, LEAF=1, GRASS=2, BRICK=3, GLASS=4, WOOD=5,
        WATER=6, PAVE=7, METAL=8, GLOW=9, ASPHALT=10, SAND=11, WOOL=12, BARK=13, MASONRY=14;
    static final int BEDROCK=0x555558, DIRT=0x866043;
    static final int HALF=1, UPPER=2, THIN=3, POST=4, PANE_X=5, PANE_Z=6, PANEL=7,
        STAIR_N=8, STAIR_S=9, STAIR_W=10, STAIR_E=11, SHORT=12, LOWER=13,CROSS=14;
    static final int GRASS_TILE=(GRASS<<24)|0x7bad48;
    static int kind(int b){return (b>>>24)&15;}
    static int rgb(int b){return b&0xffffff;}
    static int shape(int b){return b>>>28;}
    static int make(int c,int k,int s){return c|(k<<24)|(s<<28);}
    static int tint(int c,double f){
        int r=(c>>16)&255,g=(c>>8)&255,b=c&255;
        return (Math.min(255,(int)(r*f))<<16)|(Math.min(255,(int)(g*f))<<8)|Math.min(255,(int)(b*f));
    }
    static int mix(int a,int b,int k){
        int l=256-k;
        return (((a&0xff00ff)*l+(b&0xff00ff)*k)>>>8&0xff00ff)|(((a&0xff00)*l+(b&0xff00)*k)>>>8&0xff00);
    }
    static int dyed(String name,int[] colors){
        String[] names={"white","light_gray","black","gray","lime","green","light_blue","blue","cyan","yellow","orange","red","magenta","purple","pink","brown"};
        for(int i=0;i<names.length;i++) if(name.startsWith(names[i]+"_"))return colors[i];
        return -1;
    }
    // Average daylight swatches. Fine texels are generated independently in materials.js.
    static final int[] wool={0xeaeced,0x8e8e87,0x15151a,0x3f4448,0x70b91a,0x556e1c,0x3aafd9,0x35399d,0x158a91,0xf9c628,0xf17614,0xa12723,0xbe45b4,0x7a2aad,0xee8dac,0x724829};
    static final int[] concrete={0xcfd5d6,0x7d7d73,0x080a0f,0x373a3e,0x5ea918,0x495b24,0x2489c7,0x2d2f8f,0x157788,0xf1af15,0xe06101,0x8e2121,0xa9309f,0x64209c,0xd6658f,0x603c20};
    static final int[] terra={0xd2b2a1,0x876b62,0x251710,0x3a2a24,0x687635,0x4c532a,0x716d8a,0x4a3c5b,0x575b5b,0xba8523,0xa25426,0x8f3d2f,0x96586d,0x764656,0xa24e4f,0x4d3324};
    static int direction(Map<String,String> p) {
        return switch(p.getOrDefault("facing","north")){case "east"->STAIR_E;case "west"->STAIR_W;case "south"->STAIR_S;default->STAIR_N;};
    }
    static int of(String n,Map<String,String> p){
        if(n.equals("air")||n.endsWith("_air")||n.equals("light")||n.equals("barrier")||n.equals("structure_void"))return 0;
        if(n.equals("water")||n.equals("bubble_column"))return make(0x315d9f,WATER,0);
        if(n.equals("grass_block"))return GRASS_TILE;
        if(n.endsWith("_leaves")){
            int c=switch(n){
                case "azalea_leaves"->0x5a732c;case "flowering_azalea_leaves"->0x646f3d;
                case "jungle_leaves"->0x42772b;case "birch_leaves"->0x70914e;
                case "mangrove_leaves"->0x356529;case "acacia_leaves"->0x628b32;
                case "dark_oak_leaves"->0x416c22;case "spruce_leaves"->0x3d613f;
                case "cherry_leaves"->0xedb5c4;default->0x508027;};
            return make(c,LEAF,0);
        }
        int s=0,k=0,c=0x989589;
        if(n.endsWith("_slab"))s=switch(p.getOrDefault("type","bottom")){case "top"->UPPER;case "double"->0;default->HALF;};
        if(n.endsWith("_stairs"))s="top".equals(p.get("half"))?UPPER:direction(p);
        if(n.endsWith("_wall"))s=POST;
        if(n.endsWith("_fence")||n.contains("chain")||n.endsWith("_rod")||n.endsWith("_button"))s=THIN;
        if(n.endsWith("_pane")||n.endsWith("_bars")||n.endsWith("_door")||n.contains("trapdoor")){
            boolean x="true".equals(p.get("east"))||"true".equals(p.get("west"));
            boolean z="true".equals(p.get("north"))||"true".equals(p.get("south"));
            if(n.endsWith("_door")||n.endsWith("trapdoor")){
                s=direction(p)<=STAIR_S?PANE_X:PANE_Z;
                if(n.endsWith("trapdoor")&&!"true".equals(p.get("open")))s="top".equals(p.get("half"))?PANEL:LOWER;
            }else s=x&&z?CROSS:z?PANE_Z:x?PANE_X:THIN;
        }
        if(n.endsWith("carpet")||n.equals("leaf_litter")||n.contains("plate"))s=LOWER;
        if(n.contains("glass")){
            k=GLASS;
            c=n.startsWith("light_gray")?0x555e68:n.startsWith("gray")?0x282e38:n.startsWith("black")||n.equals("tinted_glass")?0x141722:
              n.startsWith("white")?0x90a1a8:n.startsWith("light_blue")?0x35739a:n.startsWith("blue")?0x273f74:
              n.startsWith("green")?0x375742:n.startsWith("cyan")?0x22606a:0x647988;
        }else if(n.contains("terracotta")){
            int d=dyed(n,terra);c=d==-1?0x985e44:d;
        }else if(n.endsWith("wool")||n.contains("concrete")||n.contains("banner")||n.endsWith("carpet")&&!n.startsWith("moss")){
            boolean smooth=n.contains("concrete");
            int d=dyed(n,smooth?concrete:wool);c=d==-1?0xd7d4c9:d;k=smooth?SOLID:WOOL;
        }else if(n.contains("quartz")){c=0xece6df;k=n.contains("bricks")?MASONRY:SOLID;}
        else if(n.contains("sandstone")||n.equals("sand")){c=n.contains("red")?0xba6321:0xe0d6aa;k=SAND;}
        else if(n.contains("blackstone")){c=n.contains("polished")?0x353139:0x2a2429;k=ASPHALT;}
        else if(n.contains("deepslate")||n.contains("basalt")){c=0x39393d;k=MASONRY;}
        else if(n.contains("cobble")){c=0x7e7e7e;k=ASPHALT;}
        else if(n.contains("stone_brick")){c=0x7a7a7a;k=MASONRY;}
        else if(n.contains("smooth_stone")){c=0x9f9f9f;k=PAVE;}
        else if(n.contains("prismarine")){c=0x39736c;k=PAVE;}
        else if(n.contains("tuff")){c=0x676b65;k=PAVE;}
        else if(n.contains("granite")){c=0x9a6b59;k=PAVE;}
        else if(n.contains("diorite")){c=0xc1c1c3;k=PAVE;}
        else if(n.contains("andesite")){c=0x848786;k=PAVE;}
        else if(n.contains("mud")){c=0x916552;k=BRICK;}
        else if(n.contains("brick")){c=n.contains("resin")?0xc96025:0x976253;k=BRICK;}
        else if(n.contains("lantern")||n.contains("froglight")||n.contains("bulb")||n.contains("end_rod")||n.contains("torch")){
            c=n.contains("sea")?0xeaffff:0xffe4a2;k=GLOW;
        }
        else if(n.contains("copper")){c=n.contains("oxidized")?0x519b8f:n.contains("weathered")?0x749d88:0xb7775e;k=METAL;}
        else if(n.contains("iron")||n.contains("chain")){c=n.contains("bars")?0x898b88:0xdcdcdc;k=METAL;}
        else if(n.contains("stripped_birch")){c=0xc5b076;k=BARK;}
        else if(n.contains("dark_oak")||n.contains("spruce")||n.contains("mangrove")||n.contains("cherry")||n.contains("birch")||n.contains("oak")||n.contains("jungle")||n.contains("acacia")||n.contains("crimson")||n.contains("bamboo")||n.contains("warped")||n.contains("shelf")){
            k=n.contains("log")||n.endsWith("_wood")?BARK:WOOD;
            c=n.startsWith("stripped_cherry")?0xd79195:n.startsWith("stripped_oak")?0xb19056:
              k==BARK?(n.contains("spruce")?0x3b2611:n.contains("acacia")?0x676157:n.contains("jungle")?0x554419:0x6d5533):
              n.contains("dark_oak")?0x432b14:n.contains("spruce")?0x735531:n.contains("birch")||n.contains("pale_oak")?0xc0af79:
              n.contains("warped")?0x3b7875:n.contains("cherry")?0xd69d9c:n.contains("acacia")?0xb76947:0xa2834f;
        }else switch(n){
            case "bedrock"->c=BEDROCK;
            case "stone"->c=0x7e7e7e;
            case "dirt","coarse_dirt","farmland","podzol"->c=DIRT;
            case "calcite","bone_block"->c=0xdfe0dd;
            case "diamond_block"->c=0x71ccc6;
            case "gold_block"->c=0xe9b84d;
            case "fern","short_grass","bush","azalea","vine","leaf_litter","moss_carpet","moss_block"->{k=GRASS;c=0x759655;if(!n.contains("moss")&&!n.contains("litter"))s=SHORT;}
            case "dandelion","poppy","allium","azure_bluet","flowering_azalea"->{c=n.equals("poppy")?0xe35c47:n.equals("allium")?0xcc79b1:0xf1d173;s=SHORT;}
        }
        return make(c,k,s);
    }
}
