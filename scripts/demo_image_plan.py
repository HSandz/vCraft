"""Kế hoạch ảnh minh họa demo; không chứa khóa hoặc địa chỉ dịch vụ riêng."""

CATEGORIES = [
    ("cuc", "Hoa cúc", [
        ("Cúc pha lê vàng", "yellow spray chrysanthemums"),
        ("Cúc pha lê trắng", "white spray chrysanthemums with green centers"),
        ("Cúc vàng đại đóa", "large golden yellow disbud chrysanthemums"),
        ("Cúc mâm xôi", "dense dome of small yellow chrysanthemums"),
        ("Cúc chi hồng", "small pink spray chrysanthemums"),
        ("Cúc kim cương", "white spider chrysanthemums with thin curled petals"),
        ("Cúc cam", "warm orange chrysanthemums"),
    ]),
    ("hong", "Hoa hồng", [
        ("Hồng đỏ", "red long-stem roses"),
        ("Hồng cổ Sapa", "deep pink many-petalled heritage roses"),
        ("Hồng nhung đỏ", "velvety dark crimson roses"),
        ("Hồng kem Juliet", "peach cream English garden roses"),
        ("Hồng phấn", "soft pink garden roses"),
        ("Hồng vàng", "bright yellow roses"),
        ("Hồng bạch", "ivory white roses"),
    ]),
    ("ly", "Hoa ly", [
        ("Ly Sorbonne hồng", "pink Oriental lilies with white edged petals"),
        ("Ly Tiber hồng", "deep pink Oriental lilies with white margins"),
        ("Ly vàng Yelloween", "yellow trumpet Oriental hybrid lilies"),
        ("Ly Siberia trắng", "pure white Oriental lilies"),
        ("Ly đỏ Red Alert", "rich red Asiatic lilies"),
        ("Ly cam", "orange Asiatic lilies"),
    ]),
    ("dong-tien", "Hoa đồng tiền", [
        ("Đồng tiền đỏ", "red gerbera daisies"),
        ("Đồng tiền cam", "orange gerbera daisies"),
        ("Đồng tiền hồng đậm", "fuchsia pink gerbera daisies"),
        ("Đồng tiền vàng", "yellow gerbera daisies"),
        ("Đồng tiền trắng", "white gerbera daisies with dark centers"),
        ("Đồng tiền mini", "small peach and pink mini gerbera daisies"),
    ]),
    ("thuoc-duoc", "Thược dược", [
        ("Thược dược đỏ cánh nhọn", "red cactus dahlias with pointed petals"),
        ("Thược dược vàng pompon", "round yellow pompon dahlias"),
        ("Thược dược cam đại đóa", "large orange dinnerplate dahlias"),
        ("Thược dược hồng phấn", "blush pink dahlias"),
        ("Thược dược trắng", "white dahlias"),
    ]),
    ("cat-tuong", "Cát tường", [
        ("Cát tường trắng", "white double lisianthus"),
        ("Cát tường hồng phấn", "blush pink double lisianthus"),
        ("Cát tường xanh nhạt", "pale green lisianthus"),
        ("Cát tường kép hồng", "pink ruffled double lisianthus"),
        ("Cát tường vàng nhạt", "pale yellow lisianthus"),
    ]),
    ("lay-on", "Lay ơn", [
        ("Lay ơn đỏ", "red gladiolus flower spikes"),
        ("Lay ơn trắng", "white gladiolus flower spikes"),
        ("Lay ơn vàng", "yellow gladiolus flower spikes"),
        ("Lay ơn cam", "orange gladiolus flower spikes"),
        ("Lay ơn hồng", "pink gladiolus flower spikes"),
    ]),
    ("hoa-mi", "Cúc họa mi", [
        ("Cúc họa mi trắng", "small white daisies with bright yellow centers"),
        ("Cúc họa mi cành dài", "long stems of small white daisies with yellow centers"),
        ("Cúc họa mi nhí", "tiny white daisies with yellow centers"),
        ("Cúc họa mi nở rộ", "profuse white daisies with golden centers"),
        ("Cúc họa mi đầu mùa", "fresh white daisies and closed green buds"),
    ]),
    ("violet", "Violet", [
        ("Violet tím", "purple stock flowers, Matthiola incana, tall flowering spikes"),
        ("Violet hồng", "pink stock flowers, Matthiola incana"),
        ("Violet trắng", "white stock flowers, Matthiola incana"),
        ("Violet tím nhạt", "lavender stock flowers, Matthiola incana"),
    ]),
    ("loa-ken", "Loa kèn", [
        ("Loa kèn trắng", "white Easter lilies, Lilium longiflorum, long trumpet flowers"),
        ("Loa kèn nụ xanh", "white Easter lilies with closed green trumpet buds"),
        ("Loa kèn đầu mùa", "white Lilium longiflorum trumpet flowers, a few buds still closed"),
        ("Loa kèn cánh dài", "elegant white trumpet lilies with long petals"),
    ]),
    ("hoa-khac", "Hoa khác", [
        ("Hướng dương", "yellow sunflowers with dark brown centers"),
        ("Mõm sói hồng", "pink snapdragon flower spikes"),
        ("Salem tím", "purple statice limonium flowers"),
        ("Baby trắng", "airy white gypsophila flowers"),
        ("Mào gà đỏ", "deep red cockscomb celosia flowers"),
    ]),
]

STYLE = (
    "Professional documentary botanical photograph at a small fictional flower farm in Tay Tuu, "
    "Hanoi, Vietnam. Authentic flat Red River Delta setting, simple practical net houses where "
    "appropriate. Soft natural light, accurate botany, detailed realistic petals and leaves, "
    "rich but natural color, calm composition, subject fills the central two thirds so a square "
    "crop stays useful. Horizontal 3:2 photograph, no collage, no frame, no typography, no labels, "
    "no watermark, no logos, no certificates, no faces in close-up. An AI illustration for demo "
    "data, not documentation of a real farm or real person. "
)


def image_plan():
    """128 ảnh độc lập: giống hoa, dạng sản phẩm, vườn, công đoạn và câu chuyện."""
    result = []

    def add(slug, title, role, detail, category=None, variant=None, stage=None):
        result.append(dict(id=slug, title=title, role=role, category=category,
                           variant=variant, stage=stage, prompt=STYLE + detail,
                           size="1536x1024", set="seed"))

    for index, (key, name, variants) in enumerate(CATEGORIES):
        for variant, (title, subject) in enumerate(variants):
            add(f"{key}-flower-{variant + 1:02d}", title, "flower",
                f"Close botanical study of {subject} growing in a healthy cultivated bed, "
                "several mature blooms at different angles, leafy background with gentle depth of field. "
                "Show the characteristic species and exact flower color clearly.", index, variant)
        subject = variants[0][1]
        add(f"{key}-arrangement", f"{name} bó tại vườn", "arrangement",
            f"A generous freshly harvested wholesale bunch of {subject}, wrapped in plain unprinted "
            "kraft paper on a wooden sorting bench at a farm, stems visible, naturally arranged, "
            "not a retail gift store, no ribbons or luxury branding.", index)
        add(f"{key}-pot", f"{name} trồng chậu", "pot",
            f"One healthy flowering potted plant of {subject} in a plain terracotta colored nursery "
            "pot, outdoors on a clean farm path, whole plant and container fully visible. "
            "Natural growth habit, accurate scale, no cut stems in a pot.", index)
        add(f"{key}-seedling", f"Cây giống {name.lower()}", "seedling",
            f"Healthy young seedlings of {subject} in a black propagation tray and a few small "
            "root-ball nursery pots, fresh green leaves, NO mature flowers, moist soil, "
            "close documentary view at a modest Vietnamese flower nursery.", index)
        add(f"{key}-garden", f"Luống {name.lower()} tại vườn minh họa", "garden",
            f"Wide view along straight cultivated rows of {subject}, a narrow earthen path, "
            "simple support netting and bamboo poles, small scale family farm, "
            "morning light, flowers and setting equally clear, no European buildings.", index)

    stages = [
        ("soil", "Làm đất và lên luống", "Freshly prepared parallel raised beds of dark loose soil, small "
         "irrigation channels, hoe and shovel set aside, NO flowers yet, low angle down the rows."),
        ("planting", "Xuống giống", "Close view of two gloved human hands carefully planting a tiny green "
         "chrysanthemum seedling into a moist raised bed, tray of seedlings at side, NO blossoms."),
        ("watering", "Tưới nhỏ giọt", "Water droplets at the base of young leafy flower plants in straight "
         "rows, black drip irrigation tubing, rich moist soil, early morning, NO mature blooms."),
        ("weeding", "Làm cỏ giữa luống", "Close view along young green flower plants, a small hand hoe "
         "beside freshly weeded soil, farm work in progress, no visible faces, NO mature flowers."),
        ("feeding", "Bón phân hữu cơ", "Gloved hands scattering a small quantity of dark compost "
         "around green chrysanthemum plants, unbranded bucket, clean farm practice, NO pesticide spraying."),
        ("netting", "Căng lưới đỡ cành", "Young tall chrysanthemum stems growing through horizontal "
         "square support mesh, bamboo posts, practical Vietnamese farm netting, detailed perspective."),
        ("buds", "Theo dõi nụ", "Macro view of healthy closed chrysanthemum flower buds among crisp "
         "green leaves, morning dew, plant inspection, NO open flowers in foreground."),
        ("lily-buds", "Bọc nụ ly", "Healthy pink lily buds protected by individual loose white "
         "mesh sleeves on tall leafy lily stems in a practical net house, accurate horticultural detail."),
        ("lights", "Thắp đèn ruộng cúc", "Night time rows of green chrysanthemum plants underneath "
         "regular strings of warm crop-control light bulbs, violet sky, believable soft exposure, "
         "not a festival, no fairy lights or lanterns."),
        ("pinching", "Tỉa nụ phụ", "Gloved hands with small clean pruning scissors beside a green "
         "chrysanthemum stem, carefully removing a side bud, main bud remains intact, no face."),
        ("inspection", "Kiểm tra lá", "Close view of a gloved hand turning over a green flower "
         "plant leaf for inspection, natural undamaged leaves, soft daylight, no bugs magnified."),
        ("harvest-cuc", "Cắt cúc sáng sớm", "Fresh yellow chrysanthemums being harvested in neat rows, "
         "gloved hands holding cut stems and pruning shears, early morning, no faces."),
        ("harvest-hong", "Cắt hồng sáng sớm", "Fresh pink and red roses harvested into a clean "
         "bucket of water beside rose beds, long straight stems, early morning light."),
        ("harvest-ly", "Thu hoạch ly", "Long stems of white and pink lilies mostly in bud, "
         "carefully stacked on a nursery bench beside lily beds, no unrelated flower species."),
        ("sorting", "Phân loại cành", "Freshly cut yellow chrysanthemum stems laid in parallel "
         "length groups on a clean farm sorting table, no labels, no printed measurements."),
        ("bundling", "Bó hoa và giữ ẩm", "Hands wrapping bundles of fresh white and yellow daisies "
         "in plain kraft paper, clean buckets of water on the farm, no visible writing."),
        ("packing", "Đóng thùng vận chuyển", "Fresh bunches of chrysanthemum flowers carefully "
         "packed inside open plain cardboard transport boxes with protective paper, no text or QR."),
        ("dispatch", "Xuất vườn", "Rear view of a parked simple Vietnamese motorbike carrying "
         "carefully tied paper-wrapped flower bundles along a flower farm lane at dawn, no rider "
         "close-up, no readable license plate, safe stable load."),
    ]
    for key, title, detail in stages:
        add(f"stage-{key}", title, "stage", detail, stage=key)

    scenes = [
        ("night-lamps", "Ruộng cúc thắp đèn", "A flower farm at blue hour, straight rows of yellow "
         "chrysanthemums under strings of warm crop-control lamps, violet dusk sky, quiet and expansive."),
        ("night-market", "Chợ hoa đêm minh họa", "Vietnamese wholesale flower market at 3 am, many "
         "paper-wrapped flower bundles stacked on low stalls, modest light bulbs, distant human "
         "silhouettes, no storefront signs, authentic and calm rather than a tourist attraction."),
        ("dawn", "Bình minh trên luống hoa", "Wide quiet flat flower fields at sunrise with light "
         "mist, rows of white daisies and yellow chrysanthemums, narrow farm paths, Hanoi countryside."),
        ("net-house", "Nhà lưới trồng hoa", "Inside a practical small Vietnamese lily net house, "
         "bamboo and galvanized posts, translucent roof, straight rows of lilies in bud, realistic scale."),
        ("wholesale", "Chuẩn bị hoa giao sỉ", "Wholesale order of pink roses and white lisianthus "
         "bundles on a clean wooden farm packing table, buckets of water, protective kraft paper."),
        ("tet", "Mùa hoa Tết minh họa", "Dense rows of golden yellow potted chrysanthemums ready "
         "for the Vietnamese Tet season, a simple nursery courtyard, no decorations or writing."),
        ("visit", "Lối tham quan nhà vườn", "Inviting narrow dry path between neat beds of pink "
         "dahlias and yellow chrysanthemums, modest net house behind, calm afternoon, no people."),
    ]
    for key, title, detail in scenes:
        add(f"scene-{key}", title, "scene", detail)
    return result + redesign_plan() + news_plan() + commercial_phase1_plan() + identity_plan() + second_farm_plan()


STYLE_V2 = (
    "Documentary photograph at a small fictional family flower farm in Tay Tuu, Hanoi, Vietnam, "
    "flat Red River Delta countryside. Accurate botany and believable farm practice. No text, "
    "no labels, no logos, no watermark, no readable signs or license plates, no faces in close-up "
    "and no identifiable people. An AI illustration for demo data, not documentation of a real "
    "farm or real person. "
)
LIGHTING = {
    "lamps": "Blue hour, deep violet sky, rows lit by regularly spaced warm crop-control incandescent bulbs on wires, bulbs glowing amber, believable long exposure, no festival lights or lanterns. ",
    "market": "3–4 am, bare warm tungsten bulbs, dark surroundings, pools of light on paper-wrapped bundles. ",
    "mist": "Early morning, low sun behind light mist, soft backlight, dew on petals. ",
    "still": "Single warm lamp from the side at night, dark weathered wooden bench, deep shadows, rich color. ",
    "dusk": "Late golden hour turning to dusk, warm low light, long shadows. ",
    "greenhouse": "Bright diffuse daylight through white shade netting inside a greenhouse, soft even shadows, fine mist in the air. ",
}
COMPOSITION = {
    "hero-wide": "Wide low angle along the rows, horizon in the upper third, calm empty sky on the left half for a headline. ",
    "hero-tall": "Vertical frame, subject in the lower half, dark open sky in the upper half for text. ",
    "hands": "Close view of working hands and forearms only, cropped at the elbows, no face, natural skin and worn work gloves where fitting. ",
    "still": "A few stems or one bunch laid on the bench, generous dark negative space, overhead three-quarter view. ",
    "macro": "Macro with shallow depth of field, one subject sharp. ",
    "aerial": "High vantage from a low rooftop over a patchwork of flower plots, net houses and low village houses, flat delta horizon, no drone distortion. ",
    "back-figure": "One person seen from behind or in profile, face hidden by a conical hat or turned away, working, figure in the lower third. ",
    "banner": "Wide calm composition, subject in the lower right third, quiet upper half for overlay text, still reads after a 3:1 crop. ",
    "object": "A single everyday object as the subject at eye level, no people, simple background. ",
    "texture": "Flat macro of a surface texture filling the frame, even light, no objects, no vignette, tileable feel. ",
}
INK_STYLE = (
    "Black ink line illustration on plain white paper, single consistent line weight, clean closed "
    "contours, no shading, no hatching, no gray tones, no text or letters, one centered subject with "
    "generous white margin, simple enough to trace into a vector drawing. "
)
CATEGORY_SLUGS = ["hoa-cuc", "hoa-hong", "hoa-ly", "hoa-dong-tien", "thuoc-duoc", "cat-tuong", "lay-on", "cuc-hoa-mi", "violet", "loa-ken", "hoa-khac"]
HAND_TASKS = [
    "Carefully removing side buds from a yellow chrysanthemum stem, main bud intact",
    "Cutting a red rose stem with secateurs and stripping lower thorns safely with a tool",
    "Putting a loose protective mesh sleeve over a closed pink Oriental lily bud",
    "Gently pulling a red gerbera stem from its base without scissors",
    "Tying a red cactus dahlia stem loosely to a bamboo support stake",
    "Cutting white double lisianthus stems with clean secateurs",
    "Gathering red gladiolus spikes into a straight bunch with soft twine",
    "Tying a small bunch of white daisies with bright yellow centers",
    "Cutting purple stock flowers, Matthiola incana, NOT African violets",
    "Tying a bundle of closed green Lilium longiflorum trumpet lily buds",
    "Cutting one yellow sunflower stem, dark brown center and broad leaves",
]


def redesign_plan():
    """47 ảnh nối sau bộ 128; không sửa prompt/thứ tự bộ gốc."""
    result = []

    def add(id, title, role, detail, light="mist", composition="hands", category=None, size="1536x1024", asset_set="seed", stage=None):
        result.append(dict(id=id, title=title, role=role, category=category, variant=None,
                           stage=stage, size=size, set=asset_set,
                           prompt=STYLE_V2 + LIGHTING[light] + COMPOSITION.get(composition, "") + detail +
                           ((" Output a vertical 2:3 portrait photograph, 1024 by 1536 pixels."
                             if size == "1024x1536" else " Output a horizontal 3:2 landscape photograph, 1536 by 1024 pixels, not widescreen 16:9.")
                            if composition in ("hero-wide", "hands", "still", "macro") else "")))

    add("brand-hero-lamps", "Ruộng cúc thắp đèn, khổ ngang", "brand", "Straight rows of yellow chrysanthemums under crop-control bulbs. A quiet expansive field, unobstructed headline space, flat horizon, no people.", "lamps", "hero-wide", asset_set="brand")
    add("brand-hero-lamps-tall", "Ruộng cúc thắp đèn, khổ dọc", "brand", "Straight rows of yellow chrysanthemums under crop-control bulbs. Empty upper half of deep violet sky, no people.", "lamps", "hero-tall", size="1024x1536", asset_set="brand")
    add("brand-night-market", "Chợ hoa đêm", "brand", "Low modest market stalls, plain paper-wrapped flower bundles, only distant anonymous silhouettes. No luxury shop or visible faces.", "market", "", asset_set="brand")
    add("brand-night-market-tall", "Trao bó cúc ở chợ đêm", "brand", "Two pairs of hands passing a plain kraft-wrapped yellow chrysanthemum bunch over a low stall, no visible body above elbows.", "market", "hands", size="1024x1536", asset_set="brand")
    add("brand-lamp-buds", "Đèn và nụ cúc", "brand", "A single warm crop-control bulb above tightly closed chrysanthemum buds, foliage below, dark violet sky, no mature flowers.", "lamps", "macro", size="1024x1536", asset_set="brand")
    add("brand-hands-kraft", "Gói cát tường trong giấy kraft", "brand", "Hands wrapping a bunch of white double lisianthus in plain unprinted kraft paper on a modest farm bench, natural fingers.", "mist", "hands", size="1024x1536", asset_set="brand")
    add("brand-dawn-mist", "Sương sớm trên luống hoa", "brand", "Flat fields of small white daisies and yellow chrysanthemums, earthen paths and modest bamboo net houses, no bulbs.", "mist", "hero-wide", asset_set="brand")
    add("brand-dusk-path", "Lối giữa luống lúc chạng vạng", "brand", "A narrow dry earthen path between flower beds, flat countryside, no people, no lamps.", "dusk", "", asset_set="brand")
    for index, (key, name, variants) in enumerate(CATEGORIES):
        add(f"{key}-hands", f"Đôi tay chăm {name.lower()}", "hands", HAND_TASKS[index] + ". Only the correct species in the work area. No artificial lights, no lettering on clothing or gloves.", "mist" if index % 2 == 0 else "dusk", category=index)
    for index, (key, name, variants) in enumerate(CATEGORIES):
        add(f"{key}-still", f"Tĩnh vật {name.lower()} ban đêm", "still", f"A few freshly cut stems of {variants[0][1]} on dark wood. No pot, no decorative objects, no visible bulb, no mixed species.", "still", "still", category=index, size="1024x1536", asset_set="brand")
    for index, (key, name, variants) in enumerate(CATEGORIES):
        if key in ("cuc", "ly"):
            continue
        add(f"{key}-stage-buds", f"Nụ {name.lower()}", "stage", f"Closed immature flower buds of {variants[0][1]} on living plants, accurate leaves and bud morphology, NO open blossoms, no lamps.", "mist", "macro", category=index, stage="buds")
    for index, (key, name, variants) in enumerate(CATEGORIES):
        if key in ("cuc", "hong", "ly"):
            continue
        add(f"{key}-stage-harvest", f"Thu hoạch {name.lower()}", "stage", HAND_TASKS[index].replace("Tying", "Harvesting and tying").replace("Gathering", "Harvesting and gathering").replace("Gently pulling", "Harvesting by gently pulling").replace("loosely to a bamboo support stake", "after cutting with secateurs") + ". Correct harvest practice, freshly cut stems, no artificial light, no other species.", category=index, stage="harvest")
    assert len(result) == 47
    return result


def news_plan():
    """16 ảnh bìa riêng cho tin tức (TK-26); nối sau 175 ảnh trước, không sửa prompt cũ.

    Không có người trong khung, không chữ; đèn chiếu sáng chỉ xuất hiện (và chỉ ở dạng tắt)
    trên ruộng cúc theo quy tắc §8.2.
    """
    result = []

    def add(key, title, light, composition, detail):
        result.append(dict(
            id=f"news-{key}", title=title, role="scene", category=None, variant=None, stage=None,
            size="1536x1024", set="seed",
            prompt=STYLE_V2 + LIGHTING[light] + COMPOSITION.get(composition, "") + detail +
            " Output a horizontal 3:2 landscape photograph, 1536 by 1024 pixels, not widescreen 16:9."))

    add("pump", "Máy bơm nước ở đầu ruộng hoa", "mist", "",
        "A small electric water pump with a black hose lying at the edge of a flat flower field, "
        "wet dark soil, rows of young green chrysanthemum plants behind, no people, no text on the pump.")
    add("dark-rows", "Ruộng cúc lúc mất điện", "dusk", "",
        "Rows of green chrysanthemum plants at dusk with unlit crop-control bulbs hanging on wires, "
        "a plain wooden pole in the distance, the field dim and quiet, no glowing lights, no people.")
    add("sacks", "Bao phân và giá thể trong kho", "dusk", "",
        "Stacked plain unprinted woven sacks of fertilizer and compressed coconut-fibre substrate "
        "blocks in a simple brick farm shed, a metal scoop on top, soft daylight from the doorway, no labels.")
    add("cold-covers", "Che phủ luống ngày rét", "mist", "",
        "Rows of flower beds partly covered with white translucent nylon sheets held by bamboo hoops "
        "on a cold misty morning, bare earthen path, flat fields, no people.")
    add("rain-net-house", "Nhà lưới sau cơn mưa", "dusk", "",
        "Inside a bamboo and galvanized net house after heavy rain, puddles on the aisle, water "
        "dripping from the translucent roof, rows of flowers inside, no people.")
    add("shade-seedlings", "Lưới che nắng cho cây giống", "mist", "",
        "Black propagation trays of small seedlings under a green shade net on bamboo posts, "
        "strong morning sun filtered through the net, a watering can nearby, no flowers open.")
    add("leaf-spot", "Lá cúc bị đốm", "mist", "macro",
        "A chrysanthemum leaf with a few small brown spots beside healthy green leaves, "
        "shallow depth of field, realistic plant disease symptom, no insects magnified.")
    add("sticky-traps", "Bẫy dính vàng giữa luống", "mist", "",
        "Yellow sticky insect traps hanging at canopy height between rows of green chrysanthemum "
        "plants in a net house, a few small insects stuck on the traps, no text on the traps.")
    add("sprayer", "Bình phun và đồ bảo hộ", "dusk", "hands",
        "Gloved hands holding a plain knapsack hand sprayer nozzle over a wooden bench beside a "
        "folded cloth face mask and rubber boots, no labels, no brand names, no chemicals visible.")
    add("kraft-rolls", "Cuộn giấy kraft và dây buộc", "mist", "",
        "Rolls of plain unprinted kraft paper, a ball of natural twine and sharp scissors on a "
        "wooden packing bench at a flower farm, a few freshly cut stems at the edge, no printing.")
    add("seed-trays", "Khay ươm xếp chồng", "mist", "",
        "Stacks of clean black propagation trays beside a bench of tiny green seedlings in a "
        "modest nursery, bamboo frame and netting overhead, no flowers.")
    add("village-lane", "Lối nhỏ trong làng sáng sớm", "mist", "",
        "A narrow concrete village lane at dawn between low brick walls and flower beds, a bicycle "
        "leaning on a wall with baskets of paper-wrapped flowers, flat countryside, no people, no signs.")
    add("mesh-repair", "Vá lưới nhà lưới", "mist", "hands",
        "Gloved hands tying a torn section of white mesh netting to a bamboo frame with plastic "
        "ties, practical repair work in a net house, no faces, no lettering.")
    add("weighing", "Cân bó hoa trước khi giao", "mist", "hands",
        "Hands holding a bundle of paper-wrapped yellow chrysanthemums on a plain hanging spring "
        "scale with a blank dial, wooden sorting table behind, no readable numbers or text.")
    add("water-channel", "Rãnh nước giữa các luống", "mist", "",
        "A narrow earthen irrigation channel with clear water flowing between raised flower beds "
        "in the early morning, planks as small gates, flat fields to the horizon, no people.")
    add("soil-test", "Nắm đất sau khi làm luống", "mist", "hands",
        "A gloved hand holding a handful of dark crumbly soil above a freshly prepared bed with a "
        "small hand trowel beside, close view, no faces, no packaging.")
    assert len(result) == 16
    return result


def commercial_phase1_plan():
    """18 ảnh thương mại Phase 1 (hộp mẫu, bó bán lẻ, ảnh đánh giá thực tế, ảnh bìa gian hàng)."""
    result = []

    def add(key, title, role, light, detail, category=None):
        result.append(dict(
            id=key, title=title, role=role, category=category, variant=None, stage=None,
            size="1536x1024", set="seed",
            prompt=STYLE_V2 + LIGHTING[light] + detail +
            " Output a horizontal 3:2 landscape photograph, 1536 by 1024 pixels, not widescreen 16:9."))

    # 6 Wholesale Sample Boxes & Retail Bouquets
    add("sample-box-cuc", "Hộp mẫu cúc Tây Tựu nhiều giống", "sample", "mist",
        "An open unprinted brown kraft cardboard sample box on a clean wooden farm table, neatly packed "
        "with three distinct varieties of freshly cut spray chrysanthemums (yellow, white, and pink) "
        "tied with natural twine, damp cotton stem wraps visible, no printed text or logos.", category=0)
    add("sample-box-hong", "Hộp mẫu hoa hồng sỉ đóng thùng", "sample", "mist",
        "An open plain kraft wholesale sample box containing neatly graded red, peach-cream, and soft "
        "pink long-stem garden roses wrapped in breathable tissue paper on a wooden sorting bench, "
        "fresh morning dew on petals, no printed labels.", category=1)
    add("sample-box-ly", "Hộp mẫu hoa ly cắt cành chọn nụ", "sample", "mist",
        "An open sturdy plain corrugated flower sample crate holding tall Oriental lily stems with closed "
        "and half-open pink Sorbonne and white Siberia buds in protective mesh sleeves, wood shavings "
        "and twine, realistic wholesale packing, no text.", category=2)
    add("sample-box-mixed", "Hộp mẫu tổng hợp 4 loài hoa làng nghề", "sample", "mist",
        "An open unprinted kraft trial box showcasing small sample bunches of yellow spray chrysanthemums, "
        "pink lisianthus, red gerbera daisies, and white baby's breath arranged side by side on a wooden "
        "farm table, natural daylight, no branding.", category=10)
    add("retail-bouquet-cattuong", "Bó cát tường bán lẻ giấy kraft", "sample", "mist",
        "A finished retail hand-tied bouquet of blush pink and white double lisianthus wrapped neatly in "
        "folded plain kraft paper with a natural linen ribbon resting on a wooden bench, soft morning "
        "light, clean natural styling without printed tags.", category=5)
    add("retail-bouquet-hoami", "Bó cúc họa mi bán lẻ đầu mùa", "sample", "mist",
        "A lush round retail bouquet of fresh small white daisies with bright yellow centers wrapped in "
        "creamy unbleached craft paper and twine on a rustic wooden stool beside a flower bed, gentle "
        "sunlight, no logos or text.", category=7)

    # 8 Verified Buyer Review Photos
    add("review-crate-cuc", "Ảnh nhận hàng thùng cúc pha lê tươi", "review", "mist",
        "Customer-perspective photo looking down into a freshly opened cardboard wholesale shipping crate "
        "packed tight with crisp yellow crystal chrysanthemums wrapped in kraft sleeves at a florist "
        "shop floor, fresh green leaves, realistic indoor morning light, no text.", category=0)
    add("review-buckets-hong", "Ảnh nhận hàng hoa hồng cắm xô dưỡng ẩm", "review", "mist",
        "Three clean plastic florist buckets filled with freshly unpacked red and peach roses hydrating "
        "in clear water on a tiled flower shop corner, stems neatly trimmed, natural daylight from a "
        "doorway, realistic customer check-in photo, no text.", category=1)
    add("review-event-ly", "Ảnh hoa ly trang trí sảnh sự kiện", "review", "dusk",
        "Two tall ceramic floor vases arranged with blooming pink Oriental lilies and white Siberia lilies "
        "in a warm bright hotel lobby reception corner, crisp petals and healthy dark green leaves, "
        "natural interior lighting, no people or signs.", category=2)
    add("review-shop-dongtien", "Ảnh bó đồng tiền tại tiệm hoa", "review", "mist",
        "Freshly delivered bunches of red, orange, and yellow gerbera daisies arranged in rows of dark "
        "buckets inside a clean neighborhood flower shop, bright healthy petals, realistic candid view, "
        "no price signs or text.", category=3)
    add("review-unpack-cattuong", "Ảnh mở hộp cát tường kép còn đọng sương", "review", "mist",
        "Unpacked bunches of pale green and blush pink double lisianthus resting on a clean florist "
        "preparation table beside opened kraft wrapping paper and pruning shears, fresh crisp blooms, "
        "no text or labels.", category=5)
    add("review-vase-hoami", "Ảnh cúc họa mi cắm bình gốm tại quán", "review", "mist",
        "A handmade stoneware vase overflowing with fresh white daisies and yellow centers on a sunlit "
        "wooden cafe table by a window, authentic customer review snapshot, soft natural shadows, no text.", category=7)
    add("review-wedding-arch", "Ảnh cổng hoa hồng và cát tường tiệc cưới", "review", "dusk",
        "A fresh outdoor garden ceremony floral arch decorated generously with peach roses, white double "
        "lisianthus, and airy white gypsophila on a green lawn in late afternoon warm light, no people, "
        "no text.", category=1)
    add("review-morning-delivery", "Ảnh giao bó hoa sáng sớm tại cửa hàng", "review", "mist",
        "Neatly stacked kraft-wrapped flower bundles of yellow chrysanthemums and pink snapdragons on a "
        "clean concrete porch at a flower shop entrance in early morning light, crisp stems, no vehicle "
        "plates or signs.", category=6)

    # 4 Distinct Storefront Hero / Garden Photos
    add("storefront-cuc-dawn", "Vườn cúc bình minh hàng luống thẳng tắp", "storefront", "mist",
        "Expansive orderly rows of golden yellow and white disbud chrysanthemums in full bloom inside a "
        "bright bamboo-and-mesh Tay Tuu flower garden at sunrise, misty flat horizon, narrow dry footpath, "
        "no people, no text.", category=0)
    add("storefront-hong-greenhouse", "Nhà lưới hoa hồng cổ và hồng đỏ", "storefront", "mist",
        "Inside a tidy airy flower greenhouse with raised beds of blooming crimson and heritage pink roses, "
        "bamboo trellises and drip irrigation lines, soft morning light filtering through white mesh, "
        "no people.", category=1)
    add("storefront-ly-mist", "Luống hoa ly dưới giàn che sương sớm", "storefront", "mist",
        "Long healthy rows of Oriental lily plants with heavy pink and white buds supported by green nylon "
        "trellis netting under a high translucent roof at dawn, quiet Tay Tuu farm view, no people.", category=2)
    add("storefront-mixed-terrace", "Khu vườn trồng nhiều loài hoa cắt cành", "storefront", "dusk",
        "Warm golden afternoon sunlight across adjacent flower beds of orange gerberas, red dahlias, "
        "and purple stock flowers separated by neat earthen walkways and a small brick tool shed, "
        "flat countryside, no people.", category=3)

    assert len(result) == 18
    return result


# Danh sách vườn demo (8 vườn nền ARTISANS + 6 vườn mở rộng EXTRA_ARTISANS) cùng chỉ số loài chính.
DEMO_FARMS = [
    ("vuon-cuc-ong-lam", "Vườn cúc Ông Lâm", 0),
    ("hong-tay-tuu-ba-hanh", "Hồng Tây Tựu Bà Hạnh", 1),
    ("vuon-ly-co-thu", "Vườn ly Cô Thu", 2),
    ("dong-tien-nha-sau", "Đồng tiền Nhà Sáu", 3),
    ("thuoc-duoc-chu-bay", "Thược dược Chú Bảy", 4),
    ("cat-tuong-hoa-mai", "Cát tường Hoa Mai", 5),
    ("lay-on-gia-bao", "Lay ơn Gia Bảo", 6),
    ("cuc-hoa-mi-tay-tuu-xanh", "Cúc họa mi Tây Tựu Xanh", 7),
    ("violet-co-bich", "Violet Cô Bích", 8),
    ("loa-ken-nha-thanh", "Loa kèn Nhà Thanh", 9),
    ("vuon-bon-mua-an", "Vườn Bốn Mùa An", 10),
    ("cuc-den-dem-nha-minh", "Cúc Đèn Đêm Nhà Minh", 0),
    ("hong-som-co-lien", "Hồng Sớm Cô Liên", 1),
    ("ly-nha-luoi-huong", "Ly Nhà Lưới Hương", 2),
]


def _size_suffix(size):
    if size == "1024x1536":
        return " Output a vertical 2:3 portrait photograph, 1024 by 1536 pixels."
    if size == "1024x1024":
        return " Output a square 1:1 image, 1024 by 1024 pixels."
    return " Output a horizontal 3:2 landscape photograph, 1536 by 1024 pixels, not widescreen 16:9."


def second_farm_plan():
    """Ảnh đại diện cho vườn thứ hai cùng loài hoa, để danh bạ và bản đồ không lặp ảnh."""
    details = [
        (0, "cuc", "Hoa cúc", "Gloved hands loosely tying a bunch of white spray chrysanthemums with green centers with soft natural twine, held over a low wooden crate beside the flower rows."),
        (1, "hong", "Hoa hồng", "Bare hands checking one half-open peach cream English garden rose bud between two fingers, leafy rose bushes behind, no cutting tool."),
        (2, "ly", "Hoa ly", "Gloved hands setting a bundle of closed white Oriental lily buds upright into a plain plastic bucket of clean water inside a white net house."),
    ]
    return [
        dict(id=f"{key}-hands-2", title=f"Đôi tay chăm {name.lower()} ở vườn thứ hai", role="hands",
             category=category, variant=None, stage=None, size="1536x1024", set="seed",
             prompt=STYLE_V2 + LIGHTING["mist"] + COMPOSITION["hands"] + detail
             + " Only the correct species in the work area. No lettering on clothing or gloves."
             + " Output a horizontal 3:2 landscape photograph, 1536 by 1024 pixels, not widescreen 16:9.")
        for category, key, name, detail in details
    ]


def identity_plan():
    """193 ảnh bản sắc làng hoa (mục 7 kế hoạch): 61 brand, 16 ink, 116 seed."""
    result = []

    def add(id, title, role, detail, light="mist", composition="", category=None, size="1536x1024", asset_set="brand", stage=None):
        result.append(dict(
            id=id, title=title, role=role, category=category, variant=None,
            stage=stage, size=size, set=asset_set,
            prompt=STYLE_V2 + LIGHTING[light] + COMPOSITION.get(composition, "") + detail + _size_suffix(size),
        ))

    def add_ink(id, title, detail):
        result.append(dict(
            id=id, title=title, role="ink", category=None, variant=None,
            stage=None, size="1024x1024", set="ink",
            prompt=INK_STYLE + detail + " Output a square 1:1 drawing, 1024 by 1024 pixels.",
        ))

    # 1. Brand: Hero theo mùa (8)
    seasons = [
        ("dong", "Mùa đông ruộng cúc thắp đèn", "lamps",
         "Straight rows of yellow chrysanthemums under warm incandescent crop-control bulbs at dusk before Tet, flat delta horizon, calm empty sky for text, no people."),
        ("xuan", "Mùa xuân vườn hồng và ly trong sương", "mist",
         "Adjacent cultivated beds of blooming pink garden roses and tall white Oriental lilies in early morning light mist, flat countryside, calm bright sky for text, no people."),
        ("he", "Mùa hè ruộng hướng dương và đồng tiền", "dusk",
         "Cultivated beds of bright yellow sunflowers and red gerbera daisies in late afternoon golden light turning to dusk, flat horizon, quiet upper sky for text, no artificial lights, no people."),
        ("thu", "Mùa thu ruộng lay ơn và cúc họa mi", "mist",
         "Straight rows of tall red gladiolus spikes beside early blooming small white daisies with yellow centers in soft autumn morning mist, flat horizon, quiet sky, no lamps, no people."),
    ]
    for season_key, title, light, detail in seasons:
        add(f"brand-hero-season-{season_key}", title, "brand", detail, light, "hero-wide")
        add(f"brand-hero-season-{season_key}-tall", f"{title}, khổ dọc", "brand", detail, light, "hero-tall", size="1024x1536")

    # 2. Brand: Hero các trang chính (7)
    add("brand-page-village", "Bình minh trên làng hoa Tây Tựu", "brand",
        "Flat Red River Delta village edge at sunrise with light mist over neat chrysanthemum and rose fields, low bamboo net houses and a brick path, calm empty sky, no people.", "mist", "hero-wide")
    add("brand-page-village-tall", "Bình minh trên làng hoa Tây Tựu, khổ dọc", "brand",
        "Flat village flower fields in early morning mist, neat rows in the lower half, calm open sky in the upper half for text, no people.", "mist", "hero-tall", size="1024x1536")
    add("brand-page-experience", "Bàn workshop bó hoa tại vườn", "brand",
        "A weathered wooden garden table under a bamboo trellis prepared for a floral workshop with plain kraft paper, twine, clean buckets of fresh cut roses and daisies, sunlit garden rows behind, no text.", "mist", "hero-wide")
    add("brand-page-experience-tall", "Bàn workshop bó hoa tại vườn, khổ dọc", "brand",
        "Wooden garden workshop table with kraft paper rolls, twine and buckets of roses and daisies in the lower half, open sunlit foliage space above, no text.", "mist", "hero-tall", size="1024x1536")
    add("brand-page-farms", "Dãy nhà vườn Tây Tựu", "brand",
        "View along a quiet village lane flanked by adjacent family flower gardens, bamboo net houses and lush blooming beds in soft morning light, flat horizon, no people.", "mist", "hero-wide")
    add("brand-page-catalog", "Luống nhiều loài hoa cắt cành", "brand",
        "Parallel cultivated beds of yellow chrysanthemums, pink roses, red gerberas and white lisianthus glowing in early morning mist, rich color contrast, quiet upper horizon, no people.", "mist", "hero-wide")
    add("brand-page-news", "Bàn tin làng hoa dưới mái lán", "brand",
        "A tidy wooden table under an open bamboo farm shed at dawn with a ceramic teapot, pruning shears and freshly cut chrysanthemum stems in a bucket, quiet field outside, no readable writing.", "mist", "hero-wide")

    # 3. Brand: Đăng nhập & đăng ký (3)
    add("brand-auth-login-tall", "Người trồng giữa ruộng cúc thắp đèn", "brand",
        "A flower farmer in dark work clothes and a traditional Vietnamese conical hat seen from behind standing quietly beside straight rows of yellow chrysanthemums under warm crop-control bulbs at blue hour, face completely hidden, deep violet upper sky.", "lamps", "back-figure", size="1024x1536")
    add("brand-auth-register-buyer", "Đôi tay nhận bó hoa gói giấy kraft", "brand",
        "Working hands gently holding a fresh bunch of pink roses and white daisies wrapped in plain unprinted brown kraft paper tied with natural twine, morning farm light, no faces.", "mist", "hands", size="1024x1024")
    add("brand-auth-register-farm", "Đôi tay đặt cây giống xuống luống", "brand",
        "Gloved farmer hands carefully planting a healthy green chrysanthemum seedling from a black nursery tray into moist raised dark soil, morning mist, no faces.", "mist", "hands", size="1024x1024")

    # 4. Brand: Một ngày ở Tây Tựu (12)
    day_moments = [
        ("0300-market", "3 giờ sáng chợ hoa đêm", "market",
         "3 am wholesale flower market stalls lit by bare warm tungsten bulbs, stacks of plain paper-wrapped chrysanthemum and rose bundles on low tables, distant anonymous silhouettes, no storefront text."),
        ("0530-harvest", "5 giờ 30 cắt hoa trong sương", "mist",
         "Early morning dew on pink roses and white daisies as gloved hands harvest fresh stems with secateurs into a clean bucket beside straight beds, farmer seen only at arms or from behind, no face."),
        ("0800-bundling", "8 giờ bó hoa trong lán", "mist",
         "Hands sorting and wrapping fresh yellow chrysanthemums and pink lisianthus in plain unprinted kraft paper on a wooden packing bench inside a bright open farm shed, no labels."),
        ("1100-greenhouse", "11 giờ tưới phun sương trong nhà lưới", "greenhouse",
         "Fine mist spray watering rows of tall leafy Oriental lilies in bud inside a bright white shade-net greenhouse at midday, bamboo and galvanized posts, no people."),
        ("1600-delivery", "16 giờ xe máy chở thùng hoa rời làng", "dusk",
         "Rear view of a simple Vietnamese motorbike loaded safely with paper-wrapped flower bundles heading down a narrow village flower lane at golden hour, rider seen strictly from behind wearing a helmet, no readable plate."),
        ("1830-lamps", "18 giờ 30 thắp đèn ruộng cúc", "lamps",
         "Straight rows of yellow chrysanthemums glowing under regularly spaced warm incandescent crop-control bulbs strung on wires at dusk, deep violet sky, no festival lanterns, no people."),
    ]
    for slug_part, title, light, detail in day_moments:
        add(f"brand-day-{slug_part}", title, "brand", detail, light, "")
        add(f"brand-day-{slug_part}-tall", f"{title}, khổ dọc", "brand", detail, light, "", size="1024x1536")

    # 5. Brand: Làng hoa Tây Tựu & gallery (9)
    add("brand-village-aerial", "Toàn cảnh ô ruộng xen nhà lưới Tây Tựu", "brand",
        "Patchwork of colorful chrysanthemum, rose and daisy beds alternating with white shade-net houses and modest low brick village roofs across the flat Red River Delta, morning mist, no people.", "mist", "aerial")
    add("brand-village-aerial-tall", "Toàn cảnh ô ruộng xen nhà lưới, khổ dọc", "brand",
        "High rooftop view looking down over geometric flower plots, white net houses and flat delta fields in morning mist, calm sky at top.", "mist", "aerial", size="1024x1536")
    add("brand-village-lane", "Đường làng giữa hai bên ruộng hoa", "brand",
        "Narrow concrete village path winding between neat flowering beds of yellow chrysanthemums and pink dahlias, flat horizon, quiet early morning light, no signs, no people.", "mist", "hero-wide")
    add("brand-village-greenhouse", "Bên trong nhà lưới Tây Tựu", "brand",
        "Inside a practical Tay Tuu shade-net greenhouse with bamboo frames, overhead mist pipes and straight rows of lisianthus and lilies in crisp diffuse daylight, no people.", "greenhouse", "")
    add("brand-village-nursery", "Khay cây giống trong vườn ươm", "brand",
        "Close macro view of healthy green chrysanthemum and rose cuttings growing in black propagation trays inside a modest nursery, fresh leaves and moist dark substrate, no blossoms.", "mist", "macro")
    add("brand-village-bicycle", "Xe đạp chở hoa dựng bên ruộng", "brand",
        "An old everyday Vietnamese bicycle carrying two bamboo baskets filled with paper-wrapped yellow chrysanthemums and red gladiolus parked quietly beside an earthen flower bed path, no rider.", "mist", "object")
    add("brand-village-bicycle-tall", "Xe đạp chở hoa dựng bên ruộng, khổ dọc", "brand",
        "Everyday bicycle with bamboo baskets full of kraft-wrapped fresh flowers leaning beside a quiet Tay Tuu farm path, vertical composition, no people.", "mist", "object", size="1024x1536")
    add("brand-village-motorbike", "Xe máy chở bó hoa nhìn từ sau", "brand",
        "Rear view from behind of a Vietnamese motorbike loaded with neat kraft-wrapped bundles of cut flowers on a quiet village lane at late afternoon dusk, no readable license plate.", "dusk", "back-figure")
    add("brand-village-kraft", "Chồng bó hoa gói giấy kraft mộc", "brand",
        "Neatly stacked bundles of fresh cut flowers wrapped in plain unprinted brown kraft paper tied with natural hemp twine on a dark weathered wooden farm bench.", "still", "still")

    # 6. Brand: 16 Khoảnh khắc (16)
    moments = [
        ("01", "Sương sớm trên cánh hồng", "mist", "macro", "1536x1024",
         "Close macro of morning dew drops glistening on velvety deep pink heritage rose petals in soft backlight, green foliage blurred behind."),
        ("02", "Hàng xô hoa trong lán", "mist", "", "1024x1536",
         "A neat row of clean farm buckets holding freshly cut pink roses, white daisies and yellow chrysanthemums resting in cool water inside a shaded bamboo farm shed, no labels."),
        ("03", "Đôi tay buộc lạt bó hoa", "mist", "hands", "1024x1024",
         "Working farmer hands tying a fresh bundle of yellow spray chrysanthemums with soft natural bamboo split twine over a wooden sorting table, no face."),
        ("04", "Phun sương tưới luống hoa", "greenhouse", "", "1536x1024",
         "Fine shimmering water spray from overhead greenhouse nozzles misting lush green flower beds in diffuse daylight, no people."),
        ("05", "Thùng xốp đóng hoa sỉ", "mist", "", "1536x1024",
         "Open clean white foam transport boxes lined with plain kraft paper and carefully arranged bunches of cut lilies and roses ready for wholesale dispatch, no printed text."),
        ("06", "Giỏ tre đựng hoa cắt sáng sớm", "mist", "object", "1024x1024",
         "A traditional woven bamboo harvest basket filled with freshly cut white and yellow daisies resting on a narrow earthen path between beds."),
        ("07", "Xe rùa giữa luống hoa", "mist", "object", "1536x1024",
         "A simple weathered farm wheelbarrow holding dark compost and hand tools parked along a straight earthen aisle between chrysanthemum beds, no people."),
        ("08", "Mưa nhẹ trên mái nhà lưới", "dusk", "", "1536x1024",
         "Raindrops beading on the translucent white shade netting roof of a Tay Tuu greenhouse at dusk over quiet green lily rows, soft moody light, no lamps."),
        ("09", "Hoàng hôn trên ruộng lay ơn", "dusk", "hero-wide", "1536x1024",
         "Late golden hour sunlight casting long warm shadows across tall straight rows of red and yellow gladiolus flower spikes, flat horizon, no lamps, no people."),
        ("10", "Kéo cắt cành và găng tay trên bàn", "still", "object", "1024x1024",
         "Used metal pruning secateurs and a pair of clean cotton gardening gloves laid beside a few cut stems on a dark wooden farm bench."),
        ("11", "Bó thược dược trên yên xe đạp", "dusk", "object", "1024x1536",
         "Freshly harvested red and orange dahlias wrapped in plain brown kraft paper resting on the rear rack of a simple bicycle beside a field at dusk, no people."),
        ("12", "Chậu nước ngâm dưỡng cành", "mist", "", "1024x1536",
         "Tall clean plastic farm tubs filled with clear water hydrating cut white lisianthus and pink rose stems in morning light inside an open shed."),
        ("13", "Hàng cọc tre và dây đỡ luống hoa", "mist", "", "1536x1024",
         "Neat straight rows of bamboo stakes and horizontal twine grids supporting lush green chrysanthemum stems in a sunlit bed, no blossoms yet."),
        ("14", "Ruộng họa mi trắng trong sương", "mist", "hero-wide", "1536x1024",
         "Expansive rows of blooming small white daisies with golden yellow centers under light morning mist on flat delta soil, no people."),
        ("15", "Nụ ly vừa hé màu trong nhà lưới", "greenhouse", "macro", "1024x1024",
         "Macro close-up of plump pink Oriental lily buds just starting to show color on strong green stems inside a net house, soft diffuse light."),
        ("16", "Bó hướng dương trên bàn gỗ mộc", "dusk", "still", "1536x1024",
         "A freshly cut bunch of bright yellow sunflowers with dark centers wrapped loosely in unprinted kraft paper on a weathered wooden sorting table."),
    ]
    for num, title, light, comp, size, detail in moments:
        add(f"brand-moment-{num}", title, "brand", detail, light, comp, size=size)

    # 7. Brand: Banner đầu trang khu làm việc (4)
    add("brand-ws-artisan", "Bình minh trên ruộng hoa nhà vườn", "brand",
        "Quiet morning sunlight over flat cultivated chrysanthemum and rose rows, gentle mist, calm open sky across the upper half for dark/light header contrast, no people.", "mist", "banner")
    add("brand-ws-buyer", "Bàn đóng gói bó hoa giao khách sỉ", "brand",
        "Calm wooden packing bench with kraft-wrapped flower bunches and twine in the lower right third, soft shaded farm shed wall above, no text.", "mist", "banner")
    add("brand-ws-board", "Toàn cảnh làng hoa lúc chiều tà", "brand",
        "Wide quiet view over patchwork flower plots and white net houses of Tay Tuu at soft late afternoon golden hour, open sky in upper half, no people.", "dusk", "banner")
    add("brand-ws-shipper", "Thùng hoa xếp gọn chuẩn bị giao", "brand",
        "Rear three-quarter view of paper-wrapped flower bundles and corrugated transport crates loaded neatly on a delivery motorbike rack by a farm lane, quiet upper backdrop, no readable plate.", "dusk", "banner")

    # 8. Brand: Kết cấu giấy (2)
    add("brand-texture-giay-do", "Kết cấu sợi giấy dó truyền thống", "brand",
        "Authentic Vietnamese traditional handmade Do paper surface texture, subtle natural cream-ivory mulberry fibers, soft even studio lighting, no folds, no ink, no border.", "mist", "texture", size="1024x1024")
    add("brand-texture-kraft", "Kết cấu giấy kraft mộc", "brand",
        "Unbleached natural brown kraft wrapping paper surface texture filling the entire frame, fine organic paper grain, flat even light, no text or creases.", "mist", "texture", size="1024x1024")

    # 9. Ink: 10 minh họa nét mực + 6 bản đồ minh họa (16)
    ink_items = [
        ("ink-bicycle", "Nét mực xe đạp chở hoa",
         "A classic Vietnamese bicycle carrying two woven baskets overflowing with cut flowers on the rear rack, side profile."),
        ("ink-carry-pole", "Nét mực gánh hoa truyền thống",
         "A traditional bamboo shoulder carrying pole with two balanced woven baskets filled with fresh flowers and stems."),
        ("ink-greenhouse", "Nét mực nhà lưới trồng hoa",
         "A modest curved-roof bamboo and shade-net flower greenhouse over neat raised flower beds, three-quarter view."),
        ("ink-lamp-post", "Nét mực cột đèn ruộng cúc",
         "A simple wooden farm utility post holding overhead wire with hanging crop-control incandescent light bulbs over chrysanthemum rows."),
        ("ink-night-market", "Nét mực sạp chợ hoa đêm",
         "A low wooden night flower market stall holding paper-wrapped flower bundles in buckets beneath a single hanging bulb."),
        ("ink-watering-can", "Nét mực bình tưới hoa",
         "A classic long-spout metal or plastic farm watering can with a rose sprinkler head, side profile."),
        ("ink-shears", "Nét mực kéo cắt cành",
         "A pair of open curved-blade gardening pruning secateurs with simple handles."),
        ("ink-kraft-bunch", "Nét mực bó hoa giấy kraft",
         "A generous cone-wrapped bunch of flowers in folded paper tied neatly with twine at the stems."),
        ("ink-seedling-tray", "Nét mực khay cây giống",
         "A rectangular nursery propagation tray filled with small leafy flower seedlings in neat cells, angled top view."),
        ("ink-chrysanthemum-8", "Nét mực hoa cúc tám cánh",
         "A symmetrical front-facing stylized eight-petal chrysanthemum blossom with a small round center, crisp botanical emblem."),
        ("ink-map-cartouche", "Nét mực khung tiêu đề bản đồ",
         "An empty decorative traditional Vietnamese scroll cartouche frame with subtle corner floral flourishes, blank center."),
        ("ink-map-compass", "Nét mực la bàn hoa cúc",
         "A simple four-point map compass rose centered with an eight-petal chrysanthemum motif, clean cardinal pointers without letters."),
        ("ink-map-greenhouse-cluster", "Nét mực cụm nhà lưới bản đồ",
         "Three small clustered arched shade-net greenhouses surrounded by neat row lines, isometric map icon style."),
        ("ink-map-market", "Nét mực sạp chợ bản đồ",
         "A small village flower market awning stall with flower baskets, isometric map icon style."),
        ("ink-map-lamp-field", "Nét mực ruộng đèn bản đồ",
         "Parallel flower beds under two posts with hanging round bulbs, isometric map icon style."),
        ("ink-map-lane", "Nét mực cổng đường làng bản đồ",
         "A modest rural brick lane corner beside flower beds and a bamboo hedge, isometric map icon style."),
    ]
    for id, title, detail in ink_items:
        add_ink(id, title, detail)

    # 10. Seed: 11 chân dung người giữ mùa hoa (<key>-keeper)
    keeper_tasks = [
        ("cuc", "Hoa cúc", "lamps", "tending rows of yellow chrysanthemums under crop-control lights at dusk, conical hat hiding face"),
        ("hong", "Hoa hồng", "mist", "harvesting red roses in early morning mist, seen from behind with conical hat"),
        ("ly", "Hoa ly", "greenhouse", "inspecting tall pink Oriental lily buds in a net house, seen in profile from behind"),
        ("dong-tien", "Hoa đồng tiền", "mist", "gathering red gerbera daisies along straight beds in morning light, seen from behind"),
        ("thuoc-duoc", "Thược dược", "dusk", "staking red dahlias to bamboo poles at golden hour, face turned away"),
        ("cat-tuong", "Cát tường", "greenhouse", "cutting white double lisianthus stems in a shade-net house, seen from behind"),
        ("lay-on", "Lay ơn", "mist", "bundling tall red gladiolus spikes beside field rows at dawn, seen from behind"),
        ("hoa-mi", "Cúc họa mi", "mist", "carrying freshly cut bunches of small white daisies in morning mist, seen from behind"),
        ("violet", "Violet", "mist", "tending rows of purple stock flowers (Matthiola incana, NOT African violet) at sunrise, seen from behind"),
        ("loa-ken", "Loa kèn", "mist", "selecting tall white trumpet lily stems (Lilium longiflorum) in early morning, seen from behind"),
        ("hoa-khac", "Hoa khác", "dusk", "harvesting bright yellow sunflowers in late afternoon sun, conical hat hiding face"),
    ]
    for index, (key, name, light, task) in enumerate(keeper_tasks):
        add(f"{key}-keeper", f"Người trồng {name.lower()}", "keeper",
            f"A Tay Tuu flower farmer {task}. Only the {name.lower()} crop in frame, natural clothing, no readable text.",
            light, "back-figure", category=index, size="1024x1536", asset_set="seed")

    # 11. Seed: 42 ảnh gallery cho 14 nhà vườn demo (farm-<slug>-{wide,shed,detail})
    for slug, farm_name, cat_index in DEMO_FARMS:
        cat_key, cat_name, variants = CATEGORIES[cat_index]
        subject = variants[0][1]
        light_wide = "lamps" if (slug == "cuc-den-dem-nha-minh") else ("greenhouse" if cat_index in (2, 5) else "mist")
        add(f"farm-{slug}-wide", f"Toàn cảnh {farm_name}", "farm",
            f"Wide view across healthy cultivated beds of {subject} at {farm_name}, straight paths, modest bamboo frames and flat delta countryside, no people, no text.",
            light_wide, "hero-wide", category=cat_index, asset_set="seed")
        add(f"farm-{slug}-shed", f"Lán bó hoa tại {farm_name}", "farm",
            f"Simple open bamboo and brick sorting shed at {farm_name} with clean wooden packing table, water buckets holding fresh {subject}, plain kraft paper and twine, no labels.",
            "mist", "", category=cat_index, asset_set="seed")
        add(f"farm-{slug}-detail", f"Chi tiết {cat_name.lower()} tại {farm_name}", "farm",
            f"Close detail of freshly thriving {subject} blooms and foliage in the garden bed, morning dew, natural farm practice, no people.",
            "mist" if cat_index != 4 else "dusk", "macro", category=cat_index, asset_set="seed")

    # 12. Seed: 40 ảnh công đoạn còn thiếu cho 10 loài không phải cúc (<key>-stage-{planting,care,sorting,packing})
    stage_specs = [
        ("planting", "Xuống giống", "hands",
         "Gloved hands planting healthy young green seedlings of {subject} into a moist raised soil bed beside a propagation tray, NO mature blossoms, no artificial lamps."),
        ("care", "Chăm sóc luống", "",
         "Young leafy {subject} plants growing evenly in straight raised soil beds with bamboo support stakes and drip irrigation tubing, crisp morning light, no lamps, no people."),
        ("sorting", "Phân loại cành", "",
         "Freshly harvested stems of {subject} arranged neatly in parallel length groups on a clean wooden farm sorting bench, no labels, no printed rulers."),
        ("packing", "Đóng gói xuất vườn", "",
         "Bunches of {subject} wrapped carefully in plain unprinted brown kraft paper and packed neatly inside an open plain corrugated transport box with protective paper, no text or QR."),
    ]
    for index, (key, name, variants) in enumerate(CATEGORIES):
        if key == "cuc":
            continue
        subject = variants[0][1]
        if key == "violet":
            subject = "purple stock flowers (Matthiola incana, NOT African violet)"
        for stage_key, stage_label, comp, template in stage_specs:
            add(f"{key}-stage-{stage_key}", f"{stage_label} {name.lower()}", "stage",
                template.format(subject=subject), "mist", comp, category=index, asset_set="seed", stage=stage_key)

    # 13. Seed: 12 ảnh trải nghiệm du lịch nông nghiệp (tour-*)
    tours = [
        ("arrange", "Workshop cắm hoa", "mist",
         "Wooden garden table under a shaded pergola with ceramic vases, fresh pink Oriental lilies and white roses arranged by workshop participants whose hands only are visible.",
         "Close view of hands arranging cut lilies and roses into a stoneware vase on a wooden garden table, buckets of stems beside, no faces."),
        ("kraft", "Workshop bó hoa giấy kraft", "mist",
         "Garden packing bench prepared with plain brown kraft paper sheets, hemp twine and fresh rose stems in water buckets, sunlight filtering through bamboo trellis.",
         "Working hands folding brown kraft paper neatly around a fresh bouquet of red roses and tying twine on a wooden farm table, no faces."),
        ("group", "Tham quan nhà vườn theo đoàn", "mist",
         "A small group of visitors seen from behind at a distance walking politely along a dry path beside straight rose beds and a net house, no identifiable faces.",
         "Distant visitors from behind observing lush flower beds while a farmer in a conical hat points down the row, no visible faces."),
        ("photo", "Chụp ảnh giữa ruộng hoa", "dusk",
         "Inviting blooming rows of yellow chrysanthemums and pink dahlias along a neat earthen pathway at late golden hour, open viewing vista, no people, no lamps.",
         "A small group of distant guests seen from behind admiring and photographing sunlit flower rows from the main path, no identifiable faces."),
        ("dawn-cut", "Tự tay cắt hoa sáng sớm", "mist",
         "Rows of blooming red roses with morning dew beside clean farm buckets and pruning shears ready on a wooden stool at sunrise.",
         "Hands wearing clean cotton gloves gently cutting a fresh rose stem with pruning shears beside a water bucket in soft morning mist, no face."),
        ("lamp-night", "Ngắm ruộng cúc thắp đèn", "lamps",
         "Expansive straight rows of yellow chrysanthemums illuminated by regular strings of warm crop-control bulbs under a deep violet dusk sky, quiet earthen viewing path, no festival lanterns.",
         "Two distant visitors seen strictly from behind standing along the border path watching glowing crop-control bulbs over yellow chrysanthemum beds at blue hour."),
    ]
    for t_key, t_title, light, cover_detail, activity_detail in tours:
        add(f"tour-{t_key}-cover", f"Ảnh bìa {t_title.lower()}", "tour", cover_detail, light, "", asset_set="seed")
        add(f"tour-{t_key}-activity", f"Hoạt động {t_title.lower()}", "tour", activity_detail, light, "", asset_set="seed")

    # 14. Seed: 11 ảnh lifestyle bó hoa trong bình gốm (<key>-lifestyle)
    for index, (key, name, variants) in enumerate(CATEGORIES):
        subject = variants[0][1]
        if key == "violet":
            subject = "purple stock flowers (Matthiola incana, NOT African violet)"
        add(f"{key}-lifestyle", f"Bó {name.lower()} cắm bình gốm", "lifestyle",
            f"A natural arrangement of freshly cut {subject} in a simple handmade ceramic vase on a warm wooden table near a sunlit window in a modest Vietnamese home or flower shop counter, no people, no text or branding.",
            "mist" if index % 2 == 0 else "dusk", "", category=index, asset_set="seed")

    assert len(result) == 193, f"Expected 193 identity assets, got {len(result)}"
    return result
