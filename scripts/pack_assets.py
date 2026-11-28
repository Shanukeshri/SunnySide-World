#!/usr/bin/env python3
import os
import sys
import glob
import re
import json
from PIL import Image

def find_file(rel):
    if not rel:
        return None
    rel = rel.lstrip('/')
    candidates = [
        rel,
        os.path.join('public', rel),
        os.path.join('Sunnyside_World_ASSET_PACK_V2.1', rel),
    ]
    if rel.startswith('assets/'):
        candidates.append(rel)
        candidates.append(os.path.join('public', rel))
    if rel.startswith('public/'):
        candidates.append(rel[7:])
    for c in candidates:
        if os.path.isfile(c):
            return c
    return None

class ShelfPacker:
    """Efficient 2D Shelf bin packer with padding"""
    def __init__(self, max_width, padding=2):
        self.max_width = max_width
        self.padding = padding
        self.shelves = [] # list of {y, height, current_x}
        self.current_y = padding
        self.max_height = 0
        self.placements = {}

    def pack(self, name, w, h):
        # Find existing shelf with compatible height (within 20% or where wasted height is minimal)
        best_shelf = None
        best_waste = 999999
        for shelf in self.shelves:
            if shelf['current_x'] + w + self.padding <= self.max_width:
                # If item fits within shelf height or exceeds slightly
                if shelf['height'] >= h:
                    waste = shelf['height'] - h
                    if waste < best_waste:
                        best_waste = waste
                        best_shelf = shelf

        if best_shelf is not None and best_waste <= max(16, h * 0.3):
            x = best_shelf['current_x']
            y = best_shelf['y']
            best_shelf['current_x'] += w + self.padding
            self.placements[name] = (x, y, w, h)
            return x, y

        # Otherwise create a new shelf
        y = self.current_y
        x = self.padding
        new_shelf = {
            'y': y,
            'height': h,
            'current_x': x + w + self.padding
        }
        self.shelves.append(new_shelf)
        self.current_y += h + self.padding
        self.max_height = max(self.max_height, self.current_y)
        self.placements[name] = (x, y, w, h)
        return x, y

def main():
    print("🚀 Starting Master Tilesheet Asset Gathering & Packing...")
    
    # Storage for all items to pack
    # Key -> { 'id': id, 'aliases': [...], 'img': PIL.Image, 'w': w, 'h': h, 'meta': {...} }
    catalog = {}

    def add_item(item_id, img, aliases=None, meta=None):
        if img.mode != 'RGBA':
            img = img.convert('RGBA')
        if item_id in catalog:
            if aliases:
                catalog[item_id]['aliases'].extend(aliases)
            return
        catalog[item_id] = {
            'id': item_id,
            'aliases': list(aliases or []),
            'img': img,
            'w': img.width,
            'h': img.height,
            'meta': dict(meta or {})
        }

    # =========================================================================
    # 1. TILES FROM spr_tileset_sunnysideworld_16px.png
    # =========================================================================
    tileset_path = find_file('Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Tileset/spr_tileset_sunnysideworld_16px.png')
    tileset_img = Image.open(tileset_path).convert('RGBA')

    with open('src/game/SurvivalRenderer.ts', 'r', encoding='utf-8') as f:
        sr_text = f.read()
    tile_crops = re.findall(r'(\w+):\s*\{\s*x:\s*(\d+),\s*y:\s*(\d+),\s*w:\s*(\d+),\s*h:\s*(\d+)\s*\}', sr_text)
    for name, x, y, w, h in tile_crops:
        x, y, w, h = int(x), int(y), int(w), int(h)
        crop = tileset_img.crop((x, y, x + w, y + h))
        add_item(f"tile_{name}", crop, aliases=[name, f"tile:{name}"], meta={'type': 'tile', 'tile_key': name, 'orig_crop': [x, y, w, h]})

    # HouseInteriorGenerator authentic crops
    with open('src/generation/HouseInteriorGenerator.ts', 'r', encoding='utf-8') as f:
        hig_text = f.read()
    hig_crops = re.findall(r'(\w+):\s*\{\s*x:\s*(\d+),\s*y:\s*(\d+),\s*w:\s*(\d+),\s*h:\s*(\d+)\s*\}', hig_text)
    for name, x, y, w, h in hig_crops:
        x, y, w, h = int(x), int(y), int(w), int(h)
        crop = tileset_img.crop((x, y, x + w, y + h))
        add_item(f"interior_tile_{name}", crop, aliases=[f"interior:{name}", name], meta={'type': 'interior_tile', 'tile_key': name, 'orig_crop': [x, y, w, h]})

    # main.ts terrain coords
    with open('src/main.ts', 'r', encoding='utf-8') as f:
        main_text = f.read()
    main_crops = re.findall(r'(\w+):\s*\{\s*x:\s*(\d+),\s*y:\s*(\d+),\s*w:\s*(\d+),\s*h:\s*(\d+)\s*\}', main_text)
    for name, x, y, w, h in main_crops:
        x, y, w, h = int(x), int(y), int(w), int(h)
        crop = tileset_img.crop((x, y, x + w, y + h))
        add_item(f"terrain_tile_{name}", crop, aliases=[f"terrain:{name}", name], meta={'type': 'terrain_tile', 'tile_key': name, 'orig_crop': [x, y, w, h]})

    # =========================================================================
    # 2. 16 HOUSES FROM houses.png
    # =========================================================================
    houses_path = find_file('houses.png')
    houses_img = Image.open(houses_path).convert('RGBA')
    
    house_crops_dict = {
        'house_cottage_01': [89, 50, 215, 204],
        'house_farmhouse_01': [435, 72, 292, 181],
        'house_barn_01': [873, 38, 179, 212],
        'house_workshop_01': [1186, 60, 274, 197],
        'house_tavern_01': [74, 270, 228, 210],
        'house_shop_01': [444, 307, 280, 174],
        'house_windmill_01': [1198, 545, 258, 158],
        'house_mansion_01': [67, 734, 240, 227],
        'house_cabin_01': [457, 769, 262, 198],
        'house_castle_01': [841, 734, 231, 232],
        'house_chapel_01': [854, 273, 227, 206],
        'house_stable_01': [1198, 303, 254, 180],
        'house_warehouse_01': [80, 490, 208, 212],
        'house_merchant_01': [445, 524, 283, 181],
        'house_blacksmith_01': [877, 486, 182, 218],
        'house_lighthouse_01': [1212, 787, 261, 181],
        'windmill_tower_base': [800, 12, 256, 247],
    }
    for hname, crop_coords in house_crops_dict.items():
        cx, cy, cw, ch = crop_coords
        crop = houses_img.crop((cx, cy, cx + cw, cy + ch))
        add_item(hname, crop, aliases=[f"houses:{hname}", f"/houses.png#{hname}"], meta={'type': 'house', 'orig_crop': crop_coords})

    # =========================================================================
    # 3. 5 TREES & 4 BUSHES FROM trees_and_bushes.png
    # =========================================================================
    tb_path = find_file('trees_and_bushes.png')
    tb_img = Image.open(tb_path).convert('RGBA')
    tree_bush_dict = {
        'tree_01': (10, 10, 50, 57),
        'tree_02': (73, 10, 48, 57),
        'tree_03': (131, 11, 51, 56),
        'tree_04': (10, 75, 49, 52),
        'tree_05': (73, 75, 49, 52),
        'bush_01': (133, 84, 46, 42),
        'bush_02': (12, 139, 46, 42),
        'bush_03': (72, 138, 48, 44),
        'bush_04': (133, 135, 48, 46),
    }
    for tb_name, (tx, ty, tw, th) in tree_bush_dict.items():
        crop = tb_img.crop((tx, ty, tx + tw, ty + th))
        add_item(tb_name, crop, aliases=[f"trees:{tb_name}", f"/trees_and_bushes.png#{tb_name}"], meta={'type': 'tree_bush', 'orig_crop': [tx, ty, tw, th]})

    # =========================================================================
    # 4. TILLED SOIL
    # =========================================================================
    soil_path = find_file('tilled_soil.png')
    soil_img = Image.open(soil_path).convert('RGBA')
    add_item('tilled_soil', soil_img, aliases=['/tilled_soil.png', '/assets/tilled_soil.png'], meta={'type': 'tile', 'tile_key': 'tilled_soil'})

    # =========================================================================
    # 5. ALL CROPS in public/assets/crops/*.png
    # =========================================================================
    for cp in sorted(glob.glob('public/assets/crops/*.png')):
        cimg = Image.open(cp).convert('RGBA')
        cname = os.path.splitext(os.path.basename(cp))[0]
        rel_url = f"/assets/crops/{cname}.png"
        add_item(f"crop_{cname}", cimg, aliases=[rel_url, cname, f"crops/{cname}.png"], meta={'type': 'crop', 'crop_name': cname})

    # =========================================================================
    # 6. ALL UI in public/assets/ui/*.png
    # =========================================================================
    for uip in sorted(glob.glob('public/assets/ui/*.png')):
        uiimg = Image.open(uip).convert('RGBA')
        uiname = os.path.splitext(os.path.basename(uip))[0]
        rel_url = f"/assets/ui/{uiname}.png"
        add_item(f"ui_{uiname}", uiimg, aliases=[rel_url, uiname, f"ui/{uiname}.png"], meta={'type': 'ui', 'ui_name': uiname})

    # =========================================================================
    # 7. ALL OTHER, VFX, PLANTS, DIARY in public/assets/
    # =========================================================================
    for folder in ['other', 'vfx', 'plants', 'diary']:
        for p in sorted(glob.glob(f'public/assets/{folder}/*.png')):
            img = Image.open(p).convert('RGBA')
            base = os.path.splitext(os.path.basename(p))[0]
            rel_url = f"/assets/{folder}/{base}.png"
            add_item(f"{folder}_{base}", img, aliases=[rel_url, f"/public/assets/{folder}/{base}.png", base], meta={'type': folder, 'name': base})

    # =========================================================================
    # 8. COZY UI ASSETS in public/assets/cozy_ui/**
    # =========================================================================
    for root, dirs, files in os.walk('public/assets/cozy_ui'):
        for f in sorted(files):
            if f.endswith('.png'):
                fp = os.path.join(root, f)
                rel_url = '/' + fp.replace('public/', '').replace('\\', '/')
                base = os.path.splitext(f)[0]
                img = Image.open(fp).convert('RGBA')
                add_item(f"cozy_{base}", img, aliases=[rel_url, base, fp.replace('public/', '')], meta={'type': 'cozy_ui', 'name': base})

    # =========================================================================
    # 9. PIXEL INVENTORY ICONS
    # =========================================================================
    for root, dirs, files in os.walk('public/assets/PixelInventoryDiaryUI_FreeDemo'):
        for f in sorted(files):
            if f.endswith('.png'):
                fp = os.path.join(root, f)
                rel_url = '/' + fp.replace('public/', '').replace('\\', '/')
                base = os.path.splitext(f)[0]
                img = Image.open(fp).convert('RGBA')
                add_item(f"pixel_ui_{base}", img, aliases=[rel_url, base], meta={'type': 'pixel_ui', 'name': base})

    # =========================================================================
    # 10. ANIMALS from Sunnyside World
    # =========================================================================
    for anim_path in sorted(glob.glob('Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Animals/*.png')):
        aimg = Image.open(anim_path).convert('RGBA')
        base = os.path.splitext(os.path.basename(anim_path))[0]
        rel_url = f"/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Animals/{base}.png"
        add_item(f"animal_{base}", aimg, aliases=[rel_url, base], meta={'type': 'animal', 'name': base})

    # =========================================================================
    # 11. ELEMENTS / CROPS (e.g. rock.png, wood.png, fish.png, wheat_02.png)
    # =========================================================================
    for elem_path in sorted(glob.glob('Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/*.png')):
        eimg = Image.open(elem_path).convert('RGBA')
        base = os.path.splitext(os.path.basename(elem_path))[0]
        rel_url = f"/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/{base}.png"
        add_item(f"element_{base}", eimg, aliases=[rel_url, base], meta={'type': 'element', 'name': base})

    # =========================================================================
    # 12. HUMAN ANIMATIONS (base, tools, hairstyles, composites)
    # =========================================================================
    # Base and Tools for all actions
    human_anims = [
        ('IDLE', 'idle', 9), ('WALK', 'walk', 8), ('WALKING', 'walk', 8), ('RUN', 'run', 8),
        ('ATTACK', 'attack', 10), ('AXE', 'axe', 10), ('MINING', 'mining', 10), ('DIG', 'dig', 13),
        ('WATERING', 'watering', 5), ('HAMMERING', 'hamering', 23), ('CARRY', 'carry', 8),
        ('HURT', 'hurt', 8), ('DEATH', 'death', 13), ('JUMP', 'jump', 9), ('CASTING', 'casting', 15),
        ('REELING', 'reeling', 13), ('CAUGHT', 'caught', 10), ('DOING', 'doing', 8), ('ROLL', 'roll', 10),
        ('SWIMMING', 'swimming', 12)
    ]
    for folder, prefix, tf in human_anims:
        for prefix_type in ['base', 'tools']:
            p = f"Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/{folder}/{prefix_type}_{prefix}_strip{tf}.png"
            if os.path.isfile(p):
                himg = Image.open(p).convert('RGBA')
                rel_url = f"/{p}"
                add_item(f"human_{folder}_{prefix_type}_{prefix}_{tf}", himg, aliases=[rel_url, f"{prefix_type}_{prefix}_strip{tf}.png"], meta={'type': 'human', 'frames': tf, 'folder': folder, 'action': prefix})

    # Hairstyles
    hairstyles = ['mophair', 'bowlhair', 'curlyhair', 'longhair', 'shorthair', 'spikeyhair']
    commonActions = [
        ('WALKING', 'walk', 8), ('WALK', 'walk', 8), ('IDLE', 'idle', 9), ('RUN', 'run', 8),
        ('CARRY', 'carry', 8), ('ATTACK', 'attack', 10), ('AXE', 'axe', 10), ('MINING', 'mining', 10),
        ('DIG', 'dig', 13), ('WATERING', 'watering', 5), ('HAMMERING', 'hamering', 23), ('JUMP', 'jump', 9)
    ]
    for h in hairstyles:
        for folder, prefix, tf in commonActions:
            p = f"Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/{folder}/{h}_{prefix}_strip{tf}.png"
            if os.path.isfile(p):
                himg = Image.open(p).convert('RGBA')
                rel_url = f"/{p}"
                add_item(f"hair_{h}_{folder}_{prefix}_{tf}", himg, aliases=[rel_url, f"{h}_{prefix}_strip{tf}.png"], meta={'type': 'hair', 'hairstyle': h, 'frames': tf, 'folder': folder, 'action': prefix})

    # Composites
    comp_dir = 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites'
    for cfile in sorted(glob.glob(f"{comp_dir}/*.png")):
        cimg = Image.open(cfile).convert('RGBA')
        base = os.path.splitext(os.path.basename(cfile))[0]
        rel_url = f"/{cfile}"
        add_item(f"composite_{base}", cimg, aliases=[rel_url, os.path.basename(cfile)], meta={'type': 'composite', 'name': base})

    # =========================================================================
    # 13. GOBLINS & SKELETONS
    # =========================================================================
    for gp in sorted(glob.glob('public/assets/characters/goblin/*.png')):
        gimg = Image.open(gp).convert('RGBA')
        base = os.path.splitext(os.path.basename(gp))[0]
        rel_url = f"/assets/characters/goblin/{base}.png"
        add_item(f"goblin_{base}", gimg, aliases=[rel_url, os.path.basename(gp)], meta={'type': 'goblin', 'name': base})

    for sp in sorted(glob.glob('public/assets/characters/skeleton/*.png')):
        simg = Image.open(sp).convert('RGBA')
        base = os.path.splitext(os.path.basename(sp))[0]
        rel_url = f"/assets/characters/skeleton/{base}.png"
        add_item(f"skeleton_{base}", simg, aliases=[rel_url, os.path.basename(sp)], meta={'type': 'skeleton', 'name': base})

    # =========================================================================
    # 14. GAMEMAKER PROPS REFERENCED IN CODE
    # =========================================================================
    gm_props = {
        'well': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well/c3d011a3-e1d2-4f14-83d7-d21b9f689713.png',
        'well_covered': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well_covered/28ee3935-0d63-4141-b01a-2338fa50e040.png',
        'trough': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_trough/e83dc18e-a89c-4aae-999e-4531c1c9bb02.png',
        'waterbowl': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_waterbowl/fb5f5698-0641-4a29-aad1-d97504abe0d6.png',
        'crate_01': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_01/658157b4-7ff5-452e-9e1d-c4cad561928b.png',
        'crate_02': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_02/d9ac3d57-03c4-4730-98eb-600ee4457ee2.png',
        'chest_01': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_chest_01_closed/496b079e-4729-46a2-8b47-cff42b294c71.png',
        'chest_ornate': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_chest_02_closed/791d5570-e16a-4994-afed-848c60f51ac2.png',
        'wildflower_01': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_01/36388643-e82c-4037-97b4-3d1fa4cb65fb.png',
        'wildflower_02': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_02/93175c94-bed5-4a79-9562-232e8f9f075e.png',
        'mushrooms_deco_blue': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_blue_01/28f072d2-4413-4dab-a4b7-7473337cd625.png',
        'mushrooms_deco_red': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_red_01/32c3ffa9-6757-47f4-9800-5b7024450659.png',
        'acorn_deco_01': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_acron/ada48c07-f133-4861-ac13-16e671ac36cd.png',
        'truffle_deco_01': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_truffle/e6dbb225-174c-41bd-ab66-36e9fff04f0a.png',
        'chair': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_chair_01/feef7d7c-b629-41cb-8196-d20519255aba.png',
        'sidetable': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_sidetable_01/e6e599b0-3edb-47fe-95cc-6aa5a7510470.png',
        'rug': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_rug_01/027742b0-79ce-4754-88e8-5ccb994a91a3.png',
        'picture': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_picture_01/7958b214-effa-4c97-b329-91addd38ef5c.png',
        'anvil': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_anvil/57ceffeb-4f94-4e27-bb37-7b4d7f393dbf.png',
        'campfire': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_campfire/d292d1cc-d3d3-4222-9506-b1c7072c523c.png',
        'firepit': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_firepit/31ab948f-42c9-47ce-9cb7-456406ed0139.png',
        'barrel_closed': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_barrel_closed/b4310058-6dec-4d35-8a31-9e73bf28de81.png',
        'barrel_open': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_barrel_open/4df50da4-b052-491d-b5d3-64c3b8907e75.png',
        'cow_prop': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_cow/6653a06e-c334-4734-837d-c040a340b59c.png',
        'sheep_prop': 'Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_sheep_01/27f1704c-07ec-423f-9cad-9b546bd1477a.png',
    }
    for gname, gpath in gm_props.items():
        if os.path.isfile(gpath):
            gimg = Image.open(gpath).convert('RGBA')
            rel_url = f"/{gpath}"
            add_item(f"gm_{gname}", gimg, aliases=[rel_url, gname], meta={'type': 'prop', 'name': gname})

    print(f"📦 Total unique assets gathered in catalog: {len(catalog)}")

    # =========================================================================
    # PACKING ALGORITHM: Sort by height descending, then pack into 4096 width
    # =========================================================================
    ATLAS_WIDTH = 4096
    PADDING = 2

    # Sort items: higher items first for tighter shelf packing
    sorted_items = sorted(catalog.values(), key=lambda it: (it['h'], it['w']), reverse=True)

    packer = ShelfPacker(ATLAS_WIDTH, padding=PADDING)
    for it in sorted_items:
        packer.pack(it['id'], it['w'], it['h'])

    atlas_height = packer.max_height
    # Make atlas dimensions clean / power of two or nice multiple (e.g. 4096 x 4096)
    if atlas_height <= 4096:
        atlas_canvas_height = 4096
    else:
        atlas_canvas_height = ((atlas_height + 511) // 512) * 512

    print(f"📐 Packed into {ATLAS_WIDTH} x {atlas_canvas_height} (content height: {atlas_height}px)")
    print(f"📊 Aspect ratio: {ATLAS_WIDTH / atlas_canvas_height:.2f} (Perfect squarish format)")

    # Create master image
    master_img = Image.new('RGBA', (ATLAS_WIDTH, atlas_canvas_height), (0, 0, 0, 0))

    registry_data = {
        'meta': {
            'width': ATLAS_WIDTH,
            'height': atlas_canvas_height,
            'totalItems': len(catalog),
            'padding': PADDING
        },
        'items': {},
        'aliasMap': {}
    }

    for it in sorted_items:
        x, y, w, h = packer.placements[it['id']]
        master_img.paste(it['img'], (x, y))
        
        item_entry = {
            'id': it['id'],
            'x': x,
            'y': y,
            'w': w,
            'h': h,
            'meta': it['meta']
        }
        registry_data['items'][it['id']] = item_entry
        # Map all aliases
        for alias in it['aliases']:
            registry_data['aliasMap'][alias] = it['id']

    # Save to public/master_tilesheet.png and public/tilesheet.png
    out_master = 'public/master_tilesheet.png'
    out_tile = 'public/tilesheet.png'
    print(f"💾 Saving {out_master}...")
    master_img.save(out_master, optimize=True)
    master_img.save(out_tile, optimize=True)
    
    file_size_mb = os.path.getsize(out_master) / (1024 * 1024)
    print(f"✅ Saved master tilesheet ({file_size_mb:.2f} MB)")

    # Also save metadata JSON
    json_path = 'public/master_tilesheet.json'
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(registry_data, f, indent=2)
    print(f"✅ Saved metadata JSON to {json_path}")

    # Generate TypeScript module
    ts_path = 'src/data/masterTilesheetData.ts'

    tile_crops_atlas = {}
    house_crops_atlas = {}
    tree_bush_crops_atlas = {}
    authentic_crops_atlas = {}
    terrain_crops_atlas = {}

    for it_id, entry in registry_data['items'].items():
        meta = entry.get('meta', {})
        mtype = meta.get('type')
        if mtype == 'tile':
            tile_crops_atlas[meta['tile_key']] = {'x': entry['x'], 'y': entry['y'], 'w': entry['w'], 'h': entry['h']}
        elif mtype == 'house':
            house_crops_atlas[it_id] = [entry['x'], entry['y'], entry['w'], entry['h']]
        elif mtype == 'tree_bush':
            tree_bush_crops_atlas[it_id] = {'x': entry['x'], 'y': entry['y'], 'w': entry['w'], 'h': entry['h']}
        elif mtype == 'interior_tile':
            authentic_crops_atlas[meta['tile_key']] = {'x': entry['x'], 'y': entry['y'], 'w': entry['w'], 'h': entry['h']}
        elif mtype == 'terrain_tile':
            terrain_crops_atlas[meta['tile_key']] = {'x': entry['x'], 'y': entry['y'], 'w': entry['w'], 'h': entry['h']}

    with open(ts_path, 'w', encoding='utf-8') as f:
        f.write("/**\n * AUTO-GENERATED MASTER TILESHEET REGISTRY\n * Contains pixel-perfect coordinates for ALL game assets on master_tilesheet.png\n */\n\n")
        f.write(f"export const MASTER_TILESHEET_PATH = '/master_tilesheet.png';\n")
        f.write(f"export const MASTER_TILESHEET_WIDTH = {ATLAS_WIDTH};\n")
        f.write(f"export const MASTER_TILESHEET_HEIGHT = {atlas_canvas_height};\n\n")
        f.write("export interface AtlasRect {\n  x: number;\n  y: number;\n  w: number;\n  h: number;\n  id?: string;\n  meta?: Record<string, any>;\n}\n\n")
        f.write("export const MASTER_TILESHEET_ITEMS: Record<string, AtlasRect> = ")
        f.write(json.dumps(registry_data['items'], indent=2))
        f.write(";\n\n")
        f.write("export const MASTER_ALIAS_MAP: Record<string, string> = ")
        f.write(json.dumps(registry_data['aliasMap'], indent=2))
        f.write(";\n\n")
        f.write("export const TILE_CROPS_ATLAS: Record<string, { x: number; y: number; w: number; h: number }> = ")
        f.write(json.dumps(tile_crops_atlas, indent=2))
        f.write(";\n\n")
        f.write("export const HOUSE_CROPS_ATLAS: Record<string, [number, number, number, number]> = ")
        f.write(json.dumps(house_crops_atlas, indent=2))
        f.write(";\n\n")
        f.write("export const TREE_BUSH_CROPS_ATLAS: Record<string, { x: number; y: number; w: number; h: number }> = ")
        f.write(json.dumps(tree_bush_crops_atlas, indent=2))
        f.write(";\n\n")
        f.write("export const AUTHENTIC_CROPS_ATLAS: Record<string, { x: number; y: number; w: number; h: number }> = ")
        f.write(json.dumps(authentic_crops_atlas, indent=2))
        f.write(";\n\n")
        f.write("export const TERRAIN_CROPS_ATLAS: Record<string, { x: number; y: number; w: number; h: number }> = ")
        f.write(json.dumps(terrain_crops_atlas, indent=2))
        f.write(";\n\n")
        f.write("""let singletonMasterImg: HTMLImageElement | null = null;

export function getMasterTilesheetImage(): HTMLImageElement {
  if (singletonMasterImg) return singletonMasterImg;
  if (typeof window !== 'undefined') {
    singletonMasterImg = new Image();
    singletonMasterImg.src = MASTER_TILESHEET_PATH;
  }
  return singletonMasterImg!;
}

export function getAtlasRect(keyOrPath: string): AtlasRect | null {
  if (!keyOrPath) return null;
  if (MASTER_TILESHEET_ITEMS[keyOrPath]) return MASTER_TILESHEET_ITEMS[keyOrPath];
  const targetId = MASTER_ALIAS_MAP[keyOrPath];
  if (targetId && MASTER_TILESHEET_ITEMS[targetId]) return MASTER_TILESHEET_ITEMS[targetId];
  // Check variations
  const clean = keyOrPath.startsWith('/') ? keyOrPath.slice(1) : '/' + keyOrPath;
  const targetId2 = MASTER_ALIAS_MAP[clean];
  if (targetId2 && MASTER_TILESHEET_ITEMS[targetId2]) return MASTER_TILESHEET_ITEMS[targetId2];
  return null;
}

export function getAtlasIconSvg(keyOrPath: string, className: string = 'slot-pixel-icon', alt: string = ''): string {
  const rect = getAtlasRect(keyOrPath);
  if (!rect) {
    return `<span class="${className}" title="${alt}"></span>`;
  }
  return `<svg class="${className}" viewBox="${rect.x} ${rect.y} ${rect.w} ${rect.h}" style="image-rendering: pixelated;" aria-label="${alt}"><image href="${MASTER_TILESHEET_PATH}" width="${MASTER_TILESHEET_WIDTH}" height="${MASTER_TILESHEET_HEIGHT}" style="image-rendering: pixelated;" /></svg>`;
}

const sliceCache = new Map<string, string>();
export function getAtlasDataUrl(keyOrPath: string): string {
  if (sliceCache.has(keyOrPath)) return sliceCache.get(keyOrPath)!;
  const rect = getAtlasRect(keyOrPath);
  if (!rect || typeof document === 'undefined') return '';
  const master = getMasterTilesheetImage();
  if (!master || !master.complete || master.naturalWidth === 0) return '';
  const cvs = document.createElement('canvas');
  cvs.width = rect.w;
  cvs.height = rect.h;
  const ctx = cvs.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(master, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  const url = cvs.toDataURL('image/png');
  sliceCache.set(keyOrPath, url);
  return url;
}

export function initMasterTilesheetCssVariables(): void {
  if (typeof document === 'undefined') return;
  const master = getMasterTilesheetImage();
  const apply = () => {
    const borderItems = [
      ['--border-frame-wood', 'cozy_Frame1_wood'],
      ['--border-square-btn-wood', 'cozy_SquareButton1_wood'],
      ['--border-square-btn-wood-pressed', 'cozy_SquarePressedButton1_wood'],
      ['--border-container-4', 'cozy_WoodenContainer4'],
      ['--border-container-5', 'cozy_WoodenContainer5'],
      ['--border-wooden-modal', 'cozy_WoodenModal'],
    ];
    const root = document.documentElement;
    for (const [varName, key] of borderItems) {
      const dUrl = getAtlasDataUrl(key);
      if (dUrl) root.style.setProperty(varName, `url("${dUrl}")`);
    }
  };
  if (master && master.complete && master.naturalWidth > 0) apply();
  else if (master) master.addEventListener('load', apply);
}
""")
    print(f"✅ Generated TypeScript module {ts_path}")

if __name__ == '__main__':
    main()

