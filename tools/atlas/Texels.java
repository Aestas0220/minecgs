import java.util.*;

/** Names only. Texel data comes from the owner's existing BlueMap render.
 * Slot 0 deliberately falls back to the low-cost family material.
 * IDs are fixed by the table, never by chunk read order or a live update. */
final class Texels {
    static final ArrayList<String> names=new ArrayList<>(List.of(""));
    static final Map<String,int[]> faces=new HashMap<>();
    static final Map<String,Integer> ids=new LinkedHashMap<>();
    static int id(String name){
        return ids.computeIfAbsent(name,key->{
            // The upper half of the sheet holds Vanilla vegetation variants.
            if(names.size()>=512)throw new IllegalArgumentException("Too many block textures");
            names.add(key);
            return names.size()-1;
        });
    }
    static void define(String[] slots,String... blocks){
        int[] lookup=Arrays.stream(slots).mapToInt(Texels::id).toArray();
        for(String block:blocks)if(faces.put(block,lookup)!=null)throw new IllegalArgumentException("Duplicate block "+block);
    }
    static {
        for(String name:"""
            acacia_leaves acacia_trapdoor allium amethyst_block amethyst_cluster azalea_leaves
            azure_bluet bamboo_fence bamboo_trapdoor bedrock big_dripleaf_stem birch_leaves
            birch_shelf birch_trapdoor black_concrete black_stained_glass black_terracotta blue_concrete
            blue_concrete_powder blue_glazed_terracotta blue_ice blue_stained_glass blue_terracotta brewing_stand
            brown_terracotta brown_wool budding_amethyst bush calcite cherry_leaves
            cherry_trapdoor chiseled_stone_bricks chiseled_sulfur coarse_dirt cobweb cracked_stone_bricks
            crimson_trapdoor crying_obsidian cyan_concrete cyan_stained_glass cyan_terracotta dandelion
            dark_oak_leaves dark_oak_shelf dark_oak_trapdoor dead_tube_coral diamond_block dirt
            dripstone_block end_rod flowering_azalea_leaves gravel gray_concrete gray_stained_glass
            gray_terracotta green_concrete green_stained_glass green_terracotta honeycomb_block iron_bars
            iron_chain iron_trapdoor jungle_leaves jungle_trapdoor lantern lapis_block
            leaf_litter light_blue_concrete light_blue_glazed_terracotta light_blue_stained_glass light_blue_terracotta light_gray_candle
            light_gray_concrete light_gray_stained_glass light_gray_terracotta lime_concrete lime_terracotta magenta_concrete
            magenta_glazed_terracotta magenta_wool mangrove_leaves mangrove_trapdoor mossy_cobblestone mossy_stone_bricks
            mud mushroom_stem nether_wart_block netherite_block note_block oak_hanging_sign
            oak_leaves oak_shelf oak_trapdoor orange_concrete orange_terracotta oxeye_daisy
            oxidized_copper_bars packed_mud pale_moss_block pale_oak_hanging_sign pale_oak_leaves pale_oak_shelf
            pale_oak_trapdoor pink_concrete pink_glazed_terracotta pink_terracotta pink_tulip purple_concrete
            purple_terracotta purpur_block quartz_bricks raw_copper_block raw_gold_block red_candle
            red_concrete red_mushroom_block red_stained_glass red_terracotta redstone_block redstone_lamp
            rooted_dirt sand sea_lantern sea_pickle short_grass shroomlight
            smooth_basalt smooth_stone spruce_leaves spruce_shelf spruce_trapdoor sulfur_bricks
            tinted_glass tuff turtle_egg vine warped_shelf warped_trapdoor
            white_concrete white_glazed_terracotta white_stained_glass white_terracotta yellow_concrete yellow_glazed_terracotta
            yellow_shulker_box yellow_stained_glass yellow_terracotta
            """.trim().split("\\s+"))define(new String[]{name},name);
        // side [top [bottom [front]]] : blocks sharing those faces
        for(String line:"""
            acacia_door_bottom acacia_door_top : acacia_door
            acacia_log : acacia_wood
            acacia_log acacia_log_top : acacia_log
            acacia_planks : acacia_button acacia_fence acacia_slab acacia_stairs
            acacia_sign : acacia_wall_sign
            andesite : andesite andesite_slab andesite_stairs andesite_wall
            anvil anvil_top : anvil
            azalea_side azalea_top : azalea
            bamboo_door_bottom bamboo_door_top : bamboo_door
            bamboo_mosaic : bamboo_mosaic bamboo_mosaic_slab bamboo_mosaic_stairs
            bamboo_planks : bamboo_planks bamboo_button bamboo_slab bamboo_stairs
            bamboo_sign : bamboo_wall_sign
            barrel_side barrel_top barrel_bottom : barrel
            beetroots_stage0 : beetroots
            big_dripleaf_side big_dripleaf_top : big_dripleaf
            birch_door_bottom birch_door_top : birch_door
            birch_log : birch_wood
            birch_log birch_log_top : birch_log
            birch_planks : birch_planks birch_button birch_fence birch_fence_gate birch_pressure_plate birch_slab birch_stairs
            birch_sign : birch_wall_sign
            black_stained_glass black_stained_glass_pane_top : black_stained_glass_pane
            black_wool : black_wool black_carpet
            blackstone : blackstone_wall
            blackstone blackstone_top : blackstone blackstone_slab blackstone_stairs
            blast_furnace_side blast_furnace_top blast_furnace_top blast_furnace_front : blast_furnace
            blue_stained_glass blue_stained_glass_pane_top : blue_stained_glass_pane
            blue_wool : blue_wool blue_carpet
            bone_block_side bone_block_top : bone_block
            bookshelf oak_planks : bookshelf
            bricks : bricks brick_slab brick_stairs brick_wall
            carrots_stage0 : carrots
            cauldron_side cauldron_top cauldron_bottom : cauldron water_cauldron
            cherry_log cherry_log_top : cherry_log
            cherry_planks : cherry_planks cherry_button cherry_fence cherry_slab cherry_stairs
            cherry_sapling : potted_cherry_sapling
            chiseled_bookshelf_side chiseled_bookshelf_top : chiseled_bookshelf
            chiseled_quartz_block chiseled_quartz_block_top : chiseled_quartz_block
            chiseled_sandstone sandstone_top : chiseled_sandstone
            chiseled_tuff chiseled_tuff_top : chiseled_tuff
            cobblestone : cobblestone cobblestone_stairs cobblestone_wall lever
            command_block_side : command_block
            composter_side composter_top composter_bottom : composter
            copper_bars : waxed_copper_bars
            copper_bulb : waxed_copper_bulb
            copper_chain : waxed_copper_chain
            copper_grate : waxed_copper_grate
            copper_trapdoor : waxed_copper_trapdoor
            crafting_table_front : crafting_table
            crimson_planks : crimson_button crimson_fence_gate crimson_slab crimson_stairs
            crimson_sign : crimson_wall_sign
            crimson_stem : crimson_hyphae
            crimson_stem crimson_stem_top : crimson_stem
            cut_copper : cut_copper waxed_cut_copper waxed_cut_copper_slab
            cut_red_sandstone red_sandstone_top : cut_red_sandstone
            cut_sandstone sandstone_top : cut_sandstone cut_sandstone_slab
            cyan_stained_glass cyan_stained_glass_pane_top : cyan_stained_glass_pane
            cyan_wool : cyan_wool cyan_carpet
            dark_oak_door_bottom dark_oak_door_top : dark_oak_door
            dark_oak_log : dark_oak_wood
            dark_oak_log dark_oak_log_top : dark_oak_log
            dark_oak_planks : dark_oak_planks dark_oak_button dark_oak_fence dark_oak_fence_gate dark_oak_slab dark_oak_stairs
            dark_oak_sapling : dark_oak_sapling potted_dark_oak_sapling
            dark_oak_sign : dark_oak_wall_sign
            dark_prismarine : dark_prismarine dark_prismarine_slab
            daylight_detector_side daylight_detector_top : daylight_detector
            deepslate_bricks : deepslate_brick_wall
            deepslate_tiles : deepslate_tiles deepslate_tile_slab deepslate_tile_stairs deepslate_tile_wall
            diorite : diorite diorite_slab diorite_stairs diorite_wall
            dirt farmland : farmland
            exposed_copper : waxed_exposed_copper
            exposed_copper_bars : waxed_exposed_copper_bars
            exposed_copper_bulb : waxed_exposed_copper_bulb
            exposed_copper_chain : waxed_exposed_copper_chain
            exposed_copper_grate : waxed_exposed_copper_grate
            exposed_copper_trapdoor : waxed_exposed_copper_trapdoor
            exposed_cut_copper : waxed_exposed_cut_copper
            fern : fern potted_fern
            flower_pot : flower_pot potted_bamboo
            flowering_azalea_side flowering_azalea_top : flowering_azalea
            furnace_side furnace_top furnace_top furnace_front : furnace
            glass : glass beacon
            glass glass_pane_top : glass_pane
            gold_block : gold_block light_weighted_pressure_plate
            granite : granite granite_slab granite_wall
            grass_block_side grass_block_top dirt : grass_block
            gray_stained_glass gray_stained_glass_pane_top : gray_stained_glass_pane
            gray_wool : gray_wool gray_carpet
            green_stained_glass green_stained_glass_pane_top : green_stained_glass_pane
            green_wool : green_wool green_carpet
            grindstone_side : grindstone
            hay_block_side hay_block_top : hay_block
            hopper_outside hopper_top : hopper
            iron_block : iron_block heavy_weighted_pressure_plate
            iron_door_bottom iron_door_top : iron_door
            jukebox_side jukebox_top : jukebox
            jungle_door_bottom jungle_door_top : jungle_door
            jungle_log : jungle_wood
            jungle_log jungle_log_top : jungle_log
            jungle_planks : jungle_planks jungle_fence jungle_pressure_plate jungle_slab jungle_stairs
            lectern_sides lectern_top oak_planks : lectern
            light_blue_stained_glass light_blue_stained_glass_pane_top : light_blue_stained_glass_pane
            light_blue_wool : light_blue_wool light_blue_carpet
            light_gray_stained_glass light_gray_stained_glass_pane_top : light_gray_stained_glass_pane
            light_gray_wool : light_gray_wool light_gray_carpet
            lightning_rod : lightning_rod waxed_lightning_rod
            lime_stained_glass lime_stained_glass_pane_top : lime_stained_glass_pane
            lime_wool : lime_wool lime_carpet
            lodestone_side lodestone_top : lodestone
            loom_side loom_top loom_bottom : loom
            mangrove_planks : mangrove_planks mangrove_button mangrove_fence mangrove_fence_gate mangrove_slab mangrove_stairs
            mangrove_sign : mangrove_wall_sign
            melon_side melon_top : melon
            moss_block : moss_block moss_carpet
            mud_bricks : mud_bricks mud_brick_slab mud_brick_stairs mud_brick_wall
            nether_bricks : nether_brick_fence
            oak_door_bottom oak_door_top : oak_door
            oak_log : oak_wood
            oak_log oak_log_top : oak_log
            oak_planks : oak_planks oak_fence oak_pressure_plate oak_slab oak_stairs tripwire_hook
            oak_sign : oak_sign oak_wall_sign
            obsidian : ender_chest
            ochre_froglight_side ochre_froglight_top : ochre_froglight
            orange_wool : orange_wool orange_carpet
            oxidized_copper : oxidized_copper waxed_oxidized_copper waxed_oxidized_copper_golem_statue
            oxidized_copper_bulb : oxidized_copper_bulb waxed_oxidized_copper_bulb
            oxidized_copper_grate : waxed_oxidized_copper_grate
            oxidized_cut_copper : oxidized_cut_copper oxidized_cut_copper_slab waxed_oxidized_cut_copper waxed_oxidized_cut_copper_slab
            pale_oak_planks : pale_oak_planks pale_oak_button pale_oak_fence pale_oak_fence_gate pale_oak_pressure_plate pale_oak_slab pale_oak_stairs
            pale_oak_sign : pale_oak_sign pale_oak_wall_sign
            pearlescent_froglight_side pearlescent_froglight_top : pearlescent_froglight
            pink_stained_glass pink_stained_glass_pane_top : pink_stained_glass_pane
            pink_wool : pink_wool pink_carpet
            podzol_side podzol_top dirt : podzol
            polished_andesite : polished_andesite polished_andesite_slab polished_andesite_stairs
            polished_basalt_side polished_basalt_top : polished_basalt
            polished_blackstone : polished_blackstone polished_blackstone_button polished_blackstone_pressure_plate polished_blackstone_slab polished_blackstone_stairs polished_blackstone_wall
            polished_deepslate : polished_deepslate polished_deepslate_slab polished_deepslate_stairs polished_deepslate_wall
            polished_diorite : polished_diorite polished_diorite_slab polished_diorite_stairs
            polished_granite : polished_granite polished_granite_slab polished_granite_stairs
            polished_sulfur : polished_sulfur polished_sulfur_slab
            polished_tuff : polished_tuff polished_tuff_slab polished_tuff_stairs polished_tuff_wall
            poppy : poppy potted_poppy
            potatoes_stage0 : potatoes
            potted_azalea_bush_side potted_azalea_bush_top : potted_azalea_bush
            potted_flowering_azalea_bush_side potted_flowering_azalea_bush_top : potted_flowering_azalea_bush
            prismarine : prismarine_slab
            prismarine_bricks : prismarine_bricks prismarine_brick_slab
            pumpkin_side pumpkin_top : pumpkin
            purple_stained_glass purple_stained_glass_pane_top : purple_stained_glass_pane
            purple_wool : purple_wool purple_carpet
            quartz_block_bottom : smooth_quartz smooth_quartz_slab smooth_quartz_stairs
            quartz_block_side quartz_block_top : quartz_block quartz_slab quartz_stairs
            quartz_pillar_side quartz_pillar_top : quartz_pillar
            red_nether_bricks : red_nether_bricks red_nether_brick_slab red_nether_brick_stairs red_nether_brick_wall
            red_sandstone red_sandstone_top red_sandstone_bottom : red_sandstone red_sandstone_slab
            red_sandstone_top : smooth_red_sandstone_stairs
            red_stained_glass red_stained_glass_pane_top : red_stained_glass_pane
            red_tulip : potted_red_tulip
            red_wool : red_wool red_carpet
            resin_bricks : resin_brick_slab
            sandstone : sandstone_wall
            sandstone sandstone_top sandstone_bottom : sandstone sandstone_slab
            sandstone_top : smooth_sandstone smooth_sandstone_slab smooth_sandstone_stairs
            scaffolding_side scaffolding_top scaffolding_bottom : scaffolding
            smoker_side smoker_top smoker_top smoker_front : smoker
            smooth_stone_slab_side smooth_stone : smooth_stone_slab
            snow : snow_block
            soul_sand : skeleton_wall_skull
            spruce_log : spruce_wood
            spruce_log spruce_log_top : spruce_log
            spruce_planks : spruce_planks spruce_fence spruce_fence_gate spruce_slab spruce_stairs
            spruce_sign : spruce_wall_sign
            stone : stone stone_button stone_pressure_plate stone_slab
            stone_bricks : stone_bricks stone_brick_slab stone_brick_stairs stone_brick_wall
            stripped_acacia_log stripped_acacia_log_top : stripped_acacia_log
            stripped_bamboo_block stripped_bamboo_block_top : stripped_bamboo_block
            stripped_birch_log : stripped_birch_wood
            stripped_birch_log stripped_birch_log_top : stripped_birch_log
            stripped_cherry_log : stripped_cherry_wood
            stripped_dark_oak_log : stripped_dark_oak_wood
            stripped_dark_oak_log stripped_dark_oak_log_top : stripped_dark_oak_log
            stripped_jungle_log : stripped_jungle_wood
            stripped_jungle_log stripped_jungle_log_top : stripped_jungle_log
            stripped_mangrove_log stripped_mangrove_log_top : stripped_mangrove_log
            stripped_oak_log : stripped_oak_wood
            stripped_oak_log stripped_oak_log_top : stripped_oak_log
            stripped_pale_oak_log : stripped_pale_oak_wood
            stripped_pale_oak_log stripped_pale_oak_log_top : stripped_pale_oak_log
            stripped_spruce_log : stripped_spruce_wood
            stripped_spruce_log stripped_spruce_log_top : stripped_spruce_log
            stripped_warped_stem : stripped_warped_hyphae
            tall_grass_bottom : tall_grass
            terracotta : terracotta decorated_pot
            trial_spawner_side_active trial_spawner_top_active trial_spawner_bottom : trial_spawner
            tuff_bricks : tuff_bricks tuff_brick_slab tuff_brick_stairs
            verdant_froglight_side verdant_froglight_top : verdant_froglight
            warped_hanging_sign : warped_wall_hanging_sign
            warped_planks : warped_planks warped_button warped_fence warped_fence_gate warped_slab warped_stairs
            warped_sign : warped_wall_sign
            weathered_copper : weathered_copper waxed_weathered_copper
            weathered_copper_bulb : waxed_weathered_copper_bulb
            weathered_copper_grate : waxed_weathered_copper_grate
            weathered_copper_trapdoor : waxed_weathered_copper_trapdoor
            weathered_cut_copper : weathered_cut_copper waxed_weathered_cut_copper waxed_weathered_cut_copper_slab waxed_weathered_cut_copper_stairs
            wheat_stage0 : wheat
            white_stained_glass white_stained_glass_pane_top : white_stained_glass_pane
            white_wool : white_wool white_carpet
            yellow_stained_glass yellow_stained_glass_pane_top : yellow_stained_glass_pane
            yellow_wool : yellow_wool yellow_carpet
            """.strip().lines().toList()){
            String[] sides=line.split(" : ");
            define(sides[0].split(" "),sides[1].split(" "));
        }
        // Append only. Published meshes use the existing numeric slots.
        define(new String[]{"mangrove_shelf"},"mangrove_shelf");
        id("grass_block_side_overlay");
    }
    // Resolve orientation once per distinct block state. Face winding is
    // +Y -Y +Z -Z +X -X. High bits encode UV rotation, cutouts and tints.
    static final int CUTOUT=1<<10,TINT=1<<11,ROTATE=1<<12,FLIP=1<<14;
    static final short[] absent=new short[6];
    static short[] select(String block, Map<String,String> state) {
        int[] slots=faces.get(block);
        if(slots==null)return absent;
        short[] result=new short[6];
        int along=switch(state.getOrDefault("axis","y")){case "z"->1;case "x"->2;default->0;};
        int front=switch(state.getOrDefault("facing","north")){case "south"->2;case "east"->4;case "west"->5;default->3;};
        boolean door=block.endsWith("_door");
        boolean bars=block.endsWith("_bars"),trap=block.endsWith("_trapdoor");
        boolean dye=block.endsWith("_leaves")||block.contains("grass")||block.contains("glass")||block.equals("vine")||block.equals("fern");
        boolean cut=door||trap||bars||block.endsWith("_grate")||block.endsWith("_chain");
        for(int f=0;f<6;f++){
            int part=0,flags=0;
            if(door)part="upper".equals(state.get("half"))?1:0;
            else if(f==front&&slots.length==4)part=3;
            else if(f/2==along&&slots.length>1)part=f==1&&slots.length>2?2:1;
            if(dye&&!(block.equals("grass_block")&&f!=0))flags|=TINT;
            if(cut&&(!bars||f>=2))flags|=CUTOUT;
            if(along!=0 && f/2!=along && (f>=2||along==2))flags|=ROTATE;
            if(trap){
                if("true".equals(state.get("open"))){
                    if("top".equals(state.get("half")))flags|=FLIP;
                }else if(f<2){
                    flags|=ROTATE*switch(front){case 2->2;case 4->3;case 5->1;default->0;};
                }
            }
            result[f]=(short)(slots[part]|flags);
        }
        return result;
    }
}
