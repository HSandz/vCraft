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
    return result + redesign_plan() + news_plan() + commercial_phase1_plan()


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
}
COMPOSITION = {
    "hero-wide": "Wide low angle along the rows, horizon in the upper third, calm empty sky on the left half for a headline. ",
    "hero-tall": "Vertical frame, subject in the lower half, dark open sky in the upper half for text. ",
    "hands": "Close view of working hands and forearms only, cropped at the elbows, no face, natural skin and worn work gloves where fitting. ",
    "still": "A few stems or one bunch laid on the bench, generous dark negative space, overhead three-quarter view. ",
    "macro": "Macro with shallow depth of field, one subject sharp. ",
}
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
