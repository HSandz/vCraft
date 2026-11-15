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
                           variant=variant, stage=stage, prompt=STYLE + detail))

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
    return result
