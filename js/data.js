// 霧港撤離：所有平衡數值都在這個檔案。試玩後直接改這裡，不用動程式。
// （用 <script> 載入而不是 JSON，這樣雙擊 index.html 也能開。）
(function (root) {
  root.FH_DATA = {
    map: {
      "width": 7,
      "height": 7,
      "cells": [
        [
          "舊港碼頭",
          "北郊溫泉",
          "屯岳纜車站",
          "火山觀測站",
          "山腳住宅",
          "北市場",
          "北嶺"
        ],
        [
          "河堤",
          "老街夜市",
          "北站",
          "天宮廟",
          "北郊機場",
          "巨蛋",
          "東站"
        ],
        [
          "河堤",
          "舊城門",
          "中央車站",
          "文創園區",
          "電子街",
          "市民大道",
          "廢墟E"
        ],
        [
          "河堤",
          "西町商圈",
          "中央醫院",
          "廢墟A",
          "新生站",
          "紀念館",
          "市政廣場"
        ],
        [
          "古廟",
          "市政總署",
          "中央銀行",
          "紀念公園",
          "森林公園",
          "影城百貨",
          "雲頂大樓"
        ],
        [
          "舊市區",
          "植物園",
          "廢墟B",
          "師範夜市",
          "科技大樓",
          "廢墟C",
          "望月山"
        ],
        [
          "青年公園",
          "南郊",
          "南岸渡口",
          "霧港大學",
          "廢墟D",
          "富陽山",
          "南嶺"
        ]
      ],
      "location_types": {
        "舊港碼頭": "dock",
        "北郊溫泉": "residential",
        "屯岳纜車站": "station",
        "火山觀測站": "civic",
        "山腳住宅": "residential",
        "北市場": "market",
        "北嶺": "mountain",
        "河堤": "riverside",
        "老街夜市": "market",
        "北站": "station",
        "天宮廟": "temple",
        "北郊機場": "military",
        "巨蛋": "civic",
        "東站": "station",
        "舊城門": "street",
        "中央車站": "station",
        "文創園區": "street",
        "電子街": "electronics",
        "市民大道": "street",
        "廢墟E": "ruin",
        "西町商圈": "market",
        "中央醫院": "hospital",
        "廢墟A": "ruin",
        "新生站": "station",
        "紀念館": "civic",
        "市政廣場": "street",
        "古廟": "temple",
        "市政總署": "military",
        "中央銀行": "vault",
        "紀念公園": "park",
        "森林公園": "park",
        "影城百貨": "market",
        "雲頂大樓": "landmark",
        "舊市區": "residential",
        "植物園": "park",
        "廢墟B": "ruin",
        "師範夜市": "market",
        "科技大樓": "electronics",
        "廢墟C": "ruin",
        "望月山": "mountain",
        "青年公園": "park",
        "南郊": "residential",
        "南岸渡口": "dock",
        "霧港大學": "campus",
        "廢墟D": "ruin",
        "富陽山": "mountain",
        "南嶺": "mountain"
      },
      "types": {
        "dock": {
          "label": "碼頭",
          "risk": "low",
          "indoor": false,
          "vehicle": true,
          "search_limit": 3
        },
        "residential": {
          "label": "住宅",
          "risk": "low",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "station": {
          "label": "車站",
          "risk": "low",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "street": {
          "label": "街區",
          "risk": "low",
          "indoor": false,
          "vehicle": true,
          "search_limit": 3
        },
        "riverside": {
          "label": "河堤",
          "risk": "low",
          "indoor": false,
          "vehicle": true,
          "search_limit": 3
        },
        "market": {
          "label": "夜市／商場",
          "risk": "medium",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "hospital": {
          "label": "醫院",
          "risk": "medium",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "electronics": {
          "label": "3C",
          "risk": "medium",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "temple": {
          "label": "廟宇",
          "risk": "medium",
          "indoor": false,
          "vehicle": true,
          "search_limit": 3
        },
        "civic": {
          "label": "公共建築",
          "risk": "medium",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "campus": {
          "label": "校園",
          "risk": "medium",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "vault": {
          "label": "金庫",
          "risk": "high",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "military": {
          "label": "軍事",
          "risk": "high",
          "indoor": false,
          "vehicle": true,
          "search_limit": 3
        },
        "landmark": {
          "label": "地標",
          "risk": "high",
          "indoor": true,
          "vehicle": true,
          "search_limit": 3
        },
        "park": {
          "label": "公園",
          "risk": "low",
          "indoor": false,
          "vehicle": false,
          "search_limit": 3,
          "hide_bonus": 0.15
        },
        "mountain": {
          "label": "山區",
          "risk": "low",
          "indoor": false,
          "vehicle": false,
          "search_limit": 3,
          "hide_bonus": 0.15
        },
        "ruin": {
          "label": "廢墟",
          "risk": "ruin",
          "indoor": false,
          "vehicle": true,
          "search_limit": 1
        }
      }
    },
    items: [
      {
        "id": "gold",
        "name": "金幣",
        "category": "valuable",
        "rarity": "common",
        "weight": 0.01,
        "slots": 1,
        "stack": 100,
        "value": 1,
        "sources": [
          "*"
        ],
        "loot_qty": [
          10,
          60
        ]
      },
      {
        "id": "old_cash",
        "name": "舊鈔一疊",
        "category": "valuable",
        "rarity": "common",
        "weight": 0.2,
        "slots": 1,
        "stack": 1,
        "value": 80,
        "sources": [
          "residential",
          "market"
        ]
      },
      {
        "id": "gold_necklace",
        "name": "金項鍊",
        "category": "valuable",
        "rarity": "rare",
        "weight": 0.1,
        "slots": 1,
        "stack": 1,
        "value": 250,
        "sources": [
          "market",
          "civic"
        ]
      },
      {
        "id": "watch",
        "name": "名錶",
        "category": "valuable",
        "rarity": "rare",
        "weight": 0.2,
        "slots": 1,
        "stack": 1,
        "value": 600,
        "sources": [
          "market",
          "landmark"
        ]
      },
      {
        "id": "laptop",
        "name": "筆電",
        "category": "valuable",
        "rarity": "rare",
        "weight": 2,
        "slots": 2,
        "stack": 1,
        "value": 700,
        "sources": [
          "electronics",
          "campus"
        ]
      },
      {
        "id": "gpu",
        "name": "顯示卡",
        "category": "valuable",
        "rarity": "epic",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 900,
        "sources": [
          "electronics"
        ]
      },
      {
        "id": "jade",
        "name": "古董玉器",
        "category": "valuable",
        "rarity": "epic",
        "weight": 3,
        "slots": 2,
        "stack": 1,
        "value": 1200,
        "sources": [
          "temple"
        ]
      },
      {
        "id": "gold_bar",
        "name": "金條",
        "category": "valuable",
        "rarity": "epic",
        "weight": 2,
        "slots": 1,
        "stack": 1,
        "value": 1500,
        "sources": [
          "vault"
        ]
      },
      {
        "id": "diamond",
        "name": "鑽石",
        "category": "diamond",
        "rarity": "legendary",
        "weight": 0.05,
        "slots": 1,
        "stack": 10,
        "value": 3000,
        "sources": [
          "vault",
          "landmark"
        ]
      },
      {
        "id": "iron_pipe",
        "name": "鐵管",
        "category": "weapon",
        "rarity": "common",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 30,
        "sources": [
          "street",
          "residential",
          "ruin",
          "riverside"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              10,
              18
            ],
            "hit": 0.85
          }
        }
      },
      {
        "id": "bat",
        "name": "棒球棍",
        "category": "weapon",
        "rarity": "common",
        "weight": 1,
        "slots": 2,
        "stack": 1,
        "value": 50,
        "sources": [
          "residential",
          "campus",
          "market"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              12,
              20
            ],
            "hit": 0.85
          }
        }
      },
      {
        "id": "fire_axe",
        "name": "消防斧",
        "category": "weapon",
        "rarity": "rare",
        "weight": 3,
        "slots": 2,
        "stack": 1,
        "value": 150,
        "sources": [
          "station",
          "civic",
          "hospital"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              20,
              35
            ],
            "hit": 0.75,
            "bleed": true
          }
        }
      },
      {
        "id": "katana",
        "name": "武士刀",
        "category": "weapon",
        "rarity": "epic",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 400,
        "sources": [
          "temple",
          "residential"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              25,
              40
            ],
            "hit": 0.8,
            "bleed": true
          }
        }
      },
      {
        "id": "pistol",
        "name": "手槍",
        "category": "weapon",
        "rarity": "rare",
        "weight": 1,
        "slots": 1,
        "stack": 1,
        "value": 300,
        "sources": [
          "military",
          "civic",
          "residential",
          "station",
          "street",
          "dock",
          "market"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              15,
              25
            ],
            "hit": 0.75,
            "ammo": "ammo_9mm",
            "mag": 15,
            "shots": 1,
            "bleed": true
          }
        }
      },
      {
        "id": "shotgun",
        "name": "霰彈槍",
        "category": "weapon",
        "rarity": "epic",
        "weight": 3.5,
        "slots": 3,
        "stack": 1,
        "value": 600,
        "sources": [
          "military",
          "residential",
          "dock",
          "street"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              30,
              70
            ],
            "hit": 0.7,
            "ammo": "ammo_12g",
            "mag": 5,
            "shots": 1,
            "bleed": true
          }
        }
      },
      {
        "id": "rifle",
        "name": "制式步槍",
        "category": "weapon",
        "rarity": "epic",
        "weight": 4,
        "slots": 3,
        "stack": 1,
        "value": 1000,
        "sources": [
          "military",
          "landmark",
          "civic"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              20,
              35
            ],
            "hit": 0.7,
            "ammo": "ammo_556",
            "mag": 30,
            "shots": 2,
            "bleed": true
          }
        }
      },
      {
        "id": "sniper_rifle",
        "name": "狙擊槍",
        "category": "weapon",
        "rarity": "epic",
        "weight": 5,
        "slots": 3,
        "stack": 1,
        "value": 1500,
        "sources": [
          "military",
          "landmark"
        ],
        "effects": {
          "weapon": {
            "dmg": [
              55,
              75
            ],
            "hit": 0.85,
            "ammo": "ammo_762",
            "mag": 5,
            "shots": 1,
            "bleed": true
          }
        }
      },
      {
        "id": "ammo_9mm",
        "name": "9mm 彈匣",
        "category": "ammo",
        "rarity": "common",
        "weight": 0.01,
        "slots": 1,
        "stack": 15,
        "value": 4,
        "sources": [
          "military",
          "civic",
          "residential",
          "station",
          "street",
          "market",
          "dock",
          "ruin"
        ],
        "loot_mags": [
          1,
          2
        ],
        "effects": {
          "caliber": "9mm",
          "rounds": 15
        }
      },
      {
        "id": "ammo_12g",
        "name": "12 號霰彈盒",
        "category": "ammo",
        "rarity": "common",
        "weight": 0.05,
        "slots": 1,
        "stack": 5,
        "value": 20,
        "sources": [
          "military",
          "residential",
          "dock",
          "street",
          "ruin"
        ],
        "loot_mags": [
          1,
          2
        ],
        "effects": {
          "caliber": "12 號霰彈",
          "rounds": 5
        }
      },
      {
        "id": "ammo_556",
        "name": "5.56 彈匣",
        "category": "ammo",
        "rarity": "rare",
        "weight": 0.012,
        "slots": 1,
        "stack": 30,
        "value": 7,
        "sources": [
          "military",
          "landmark",
          "civic",
          "station"
        ],
        "loot_mags": [
          1,
          1
        ],
        "effects": {
          "caliber": "5.56",
          "rounds": 30
        }
      },
      {
        "id": "ammo_762",
        "name": "7.62 彈匣",
        "category": "ammo",
        "rarity": "rare",
        "weight": 0.025,
        "slots": 1,
        "stack": 5,
        "value": 30,
        "sources": [
          "military",
          "landmark"
        ],
        "loot_mags": [
          1,
          1
        ],
        "effects": {
          "caliber": "7.62",
          "rounds": 5
        }
      },
      {
        "id": "wood_board",
        "name": "木板",
        "category": "shield",
        "rarity": "common",
        "weight": 5,
        "slots": 3,
        "stack": 1,
        "value": 40,
        "sources": [
          "ruin",
          "residential",
          "street"
        ],
        "effects": {
          "block": 20
        }
      },
      {
        "id": "down_jacket",
        "name": "厚羽絨衣",
        "category": "armor",
        "rarity": "common",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 60,
        "sources": [
          "residential",
          "market"
        ],
        "effects": {
          "reduction": 0.08,
          "durability": 20
        }
      },
      {
        "id": "police_vest",
        "name": "警用防彈背心",
        "category": "armor",
        "rarity": "rare",
        "weight": 4,
        "slots": 2,
        "stack": 1,
        "value": 400,
        "sources": [
          "civic",
          "military"
        ],
        "effects": {
          "reduction": 0.3,
          "durability": 80
        }
      },
      {
        "id": "military_vest",
        "name": "軍用防彈背心",
        "category": "armor",
        "rarity": "epic",
        "weight": 8,
        "slots": 3,
        "stack": 1,
        "value": 1200,
        "sources": [
          "military"
        ],
        "effects": {
          "reduction": 0.45,
          "durability": 120
        }
      },
      {
        "id": "helmet",
        "name": "頭盔",
        "category": "helmet",
        "rarity": "rare",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 200,
        "sources": [
          "military",
          "civic"
        ],
        "effects": {
          "headshot": 0.03
        }
      },
      {
        "id": "aluminium_shield",
        "name": "鋁製盾牌",
        "category": "shield",
        "rarity": "rare",
        "weight": 6,
        "slots": 3,
        "stack": 1,
        "value": 300,
        "sources": [
          "civic",
          "street"
        ],
        "effects": {
          "block": 60
        }
      },
      {
        "id": "dust_mask",
        "name": "防塵口罩",
        "category": "mask",
        "rarity": "common",
        "weight": 0.1,
        "slots": 1,
        "stack": 1,
        "value": 30,
        "sources": [
          "*"
        ],
        "effects": {
          "ash_reduction": 0.2
        }
      },
      {
        "id": "dust_respirator",
        "name": "防塵面具",
        "category": "mask",
        "rarity": "rare",
        "weight": 0.4,
        "slots": 1,
        "stack": 1,
        "value": 250,
        "sources": [
          "hospital",
          "civic",
          "station"
        ],
        "effects": {
          "ash_reduction": 0.4
        }
      },
      {
        "id": "gas_mask",
        "name": "軍用防毒面具",
        "category": "mask",
        "rarity": "epic",
        "weight": 1,
        "slots": 1,
        "stack": 1,
        "value": 600,
        "sources": [
          "military"
        ],
        "effects": {
          "ash_reduction": 0.6
        }
      },
      {
        "id": "bandage",
        "name": "繃帶",
        "category": "medical",
        "rarity": "common",
        "weight": 0.1,
        "slots": 1,
        "stack": 5,
        "value": 20,
        "sources": [
          "*"
        ],
        "effects": {
          "heal": 10,
          "stop_bleed": true
        }
      },
      {
        "id": "first_aid",
        "name": "急救包",
        "category": "medical",
        "rarity": "rare",
        "weight": 0.5,
        "slots": 1,
        "stack": 1,
        "value": 80,
        "sources": [
          "hospital",
          "station",
          "civic"
        ],
        "effects": {
          "heal": 40
        }
      },
      {
        "id": "med_kit",
        "name": "軍用醫療箱",
        "category": "medical",
        "rarity": "epic",
        "weight": 2,
        "slots": 2,
        "stack": 1,
        "value": 200,
        "sources": [
          "hospital",
          "military"
        ],
        "effects": {
          "heal": 80,
          "stop_bleed": true,
          "cure_fracture": true
        }
      },
      {
        "id": "oxygen",
        "name": "氧氣罐",
        "category": "medical",
        "rarity": "rare",
        "weight": 1,
        "slots": 1,
        "stack": 1,
        "value": 120,
        "sources": [
          "hospital",
          "civic"
        ],
        "effects": {
          "oxygen_turns": 3
        }
      },
      {
        "id": "fire_blanket",
        "name": "防火毯",
        "category": "medical",
        "rarity": "common",
        "weight": 1,
        "slots": 1,
        "stack": 1,
        "value": 150,
        "sources": [
          "residential",
          "hospital",
          "station",
          "civic"
        ],
        "effects": {
          "lava_reduction": 0.5
        }
      },
      {
        "id": "energy_drink",
        "name": "能量飲料",
        "category": "food",
        "rarity": "common",
        "weight": 0.3,
        "slots": 1,
        "stack": 3,
        "value": 15,
        "sources": [
          "*"
        ],
        "effects": {
          "stamina": 40,
          "free": true,
          "heal": 15
        }
      },
      {
        "id": "canned_food",
        "name": "罐頭",
        "category": "food",
        "rarity": "common",
        "weight": 0.4,
        "slots": 1,
        "stack": 3,
        "value": 10,
        "sources": [
          "*"
        ],
        "effects": {
          "stamina": 25,
          "free": true,
          "heal": 10
        }
      },
      {
        "id": "water",
        "name": "水",
        "category": "food",
        "rarity": "common",
        "weight": 0.5,
        "slots": 1,
        "stack": 3,
        "value": 10,
        "sources": [
          "station",
          "market",
          "residential"
        ],
        "effects": {
          "stamina": 10,
          "free": true,
          "heal": 5
        }
      },
      {
        "id": "small_backpack",
        "name": "小背包",
        "category": "backpack",
        "rarity": "common",
        "weight": 0.5,
        "slots": 3,
        "stack": 1,
        "value": 100,
        "sources": [
          "residential",
          "market",
          "campus",
          "station",
          "street",
          "ruin",
          "riverside"
        ],
        "effects": {
          "capacity": 16
        }
      },
      {
        "id": "tactical_backpack",
        "name": "中背包",
        "category": "backpack",
        "rarity": "rare",
        "weight": 1.5,
        "slots": 3,
        "stack": 1,
        "value": 400,
        "sources": [
          "civic",
          "military",
          "station",
          "campus",
          "dock",
          "market",
          "electronics"
        ],
        "effects": {
          "capacity": 24
        }
      },
      {
        "id": "hiking_backpack",
        "name": "大背包",
        "category": "backpack",
        "rarity": "epic",
        "weight": 2.5,
        "slots": 3,
        "stack": 1,
        "value": 900,
        "sources": [
          "residential",
          "mountain",
          "park",
          "campus",
          "dock"
        ],
        "effects": {
          "capacity": 32
        }
      },
      {
        "id": "keycard",
        "hint": "中央車站地下月台（C3）撤離要用，用完就沒了",
        "name": "鑰匙卡",
        "category": "key",
        "rarity": "epic",
        "weight": 0.05,
        "slots": 1,
        "stack": 1,
        "value": 300,
        "sources": [
          "station",
          "civic"
        ]
      },
      {
        "id": "flare",
        "hint": "第 20 回合後到雲頂大樓（G5）頂樓叫直升機撤離要用",
        "name": "信號彈",
        "category": "key",
        "rarity": "epic",
        "weight": 0.5,
        "slots": 1,
        "stack": 1,
        "value": 300,
        "sources": [
          "landmark",
          "military"
        ]
      },
      {
        "id": "crowbar",
        "name": "撬棍",
        "category": "tool",
        "rarity": "rare",
        "weight": 2,
        "slots": 2,
        "stack": 1,
        "value": 120,
        "sources": [
          "ruin",
          "street",
          "station"
        ],
        "hint": "可以撬開中央銀行（C5）的金庫"
      },
      {
        "id": "repair_kit",
        "name": "修理工具",
        "category": "tool",
        "rarity": "rare",
        "weight": 2,
        "slots": 2,
        "stack": 1,
        "value": 150,
        "sources": [
          "street",
          "station",
          "electronics"
        ]
      },
      {
        "id": "fuel_can",
        "name": "汽油桶",
        "category": "tool",
        "rarity": "common",
        "weight": 4,
        "slots": 2,
        "stack": 1,
        "value": 40,
        "sources": [
          "street",
          "dock",
          "military"
        ],
        "effects": {
          "fuel": 20
        }
      },
      {
        "id": "cardboard_box",
        "name": "大型紙箱",
        "category": "tactical",
        "rarity": "rare",
        "weight": 1.5,
        "slots": 2,
        "stack": 1,
        "value": 60,
        "sources": [
          "residential",
          "market",
          "station",
          "street",
          "civic"
        ],
        "effects": {
          "box": true
        },
        "hint": "躲進去 2 回合，非常難被發現（用掉這回合，紙箱會壞掉）"
      },
      {
        "id": "smoke_grenade",
        "name": "煙霧彈",
        "category": "tactical",
        "rarity": "rare",
        "weight": 0.4,
        "slots": 1,
        "stack": 3,
        "value": 150,
        "sources": [
          "military",
          "civic",
          "station"
        ],
        "effects": {
          "smoke": true
        },
        "hint": "戰鬥中丟出，保證逃跑成功、不會掉東西"
      },
      {
        "id": "flashbang",
        "name": "閃光彈",
        "category": "tactical",
        "rarity": "rare",
        "weight": 0.4,
        "slots": 1,
        "stack": 3,
        "value": 150,
        "sources": [
          "military",
          "civic"
        ],
        "effects": {
          "flash": true
        },
        "hint": "同一格看得到的人下一回合都暈眩、無法行動"
      },
      {
        "id": "morphine",
        "name": "嗎啡",
        "category": "medical",
        "rarity": "epic",
        "weight": 0.1,
        "slots": 1,
        "stack": 3,
        "value": 250,
        "sources": [
          "hospital",
          "military"
        ],
        "effects": {
          "morphine_turns": 3,
          "heal": 10
        },
        "hint": "3 回合內受到的傷害 −30%、流血不扣血"
      }
    ],
    loot: {
      "rarity_weights": {
        "low": {
          "common": 70,
          "rare": 25,
          "epic": 5,
          "legendary": 0
        },
        "medium": {
          "common": 55,
          "rare": 30,
          "epic": 13,
          "legendary": 2
        },
        "high": {
          "common": 40,
          "rare": 35,
          "epic": 20,
          "legendary": 5
        },
        "ruin": {
          "common": 85,
          "rare": 15,
          "epic": 0,
          "legendary": 0
        }
      },
      "cards_per_search": [
        1,
        3
      ]
    },
    zone: {
      "phases": [
        {
          "announce": 10,
          "apply": 13,
          "size": 5,
          "damage": 3
        },
        {
          "announce": 18,
          "apply": 21,
          "size": 3,
          "damage": 6
        },
        {
          "announce": 26,
          "apply": 29,
          "size": 1,
          "damage": 25
        }
      ],
      "escalations": [
        {
          "from_turn": 26,
          "damage": 12
        }
      ],
      "final_reveal_turn": 26,
      "end_turn": 34,
      "end_damage": 50
    },
    extractions: [
      {
        "id": "old_dock",
        "name": "舊港碼頭",
        "location": [
          0,
          0
        ],
        "requirement": {
          "type": "none"
        }
      },
      {
        "id": "airport",
        "name": "北郊機場",
        "location": [
          4,
          1
        ],
        "requirement": {
          "type": "pay_gold",
          "amount": 300
        }
      },
      {
        "id": "metro",
        "name": "中央車站地下月台",
        "location": [
          2,
          2
        ],
        "requirement": {
          "type": "item",
          "item": "keycard",
          "consume": true
        }
      },
      {
        "id": "ferry",
        "name": "南岸渡口",
        "location": [
          2,
          6
        ],
        "requirement": {
          "type": "wait",
          "turns": 2
        }
      },
      {
        "id": "heli",
        "name": "雲頂大樓頂樓直升機",
        "location": [
          6,
          4
        ],
        "requirement": {
          "type": "item",
          "item": "flare",
          "consume": true,
          "min_turn": 20
        }
      }
    ],
    vehicles: {
      "on_foot": {
        "walk": {
          "name": "步行",
          "steps": 1,
          "stamina": 5,
          "noise": 0
        },
        "run": {
          "name": "跑步",
          "steps": 2,
          "stamina": 15,
          "noise": 1,
          "max_weight": 20
        },
        "weight_limit": 30
      },
      "vehicles": {
        "bicycle": {
          "name": "腳踏車",
          "steps": 2,
          "weight_limit": 35,
          "fuel_max": null,
          "fuel_per_turn": 0,
          "durability": 20,
          "noise": 0,
          "engine": false,
          "damage_reduction": 0,
          "evasion": 0
        },
        "motorcycle": {
          "name": "機車",
          "steps": 3,
          "weight_limit": 45,
          "fuel_max": 30,
          "fuel_per_turn": 3,
          "durability": 40,
          "noise": 2,
          "engine": true,
          "damage_reduction": 0,
          "evasion": 0.3
        },
        "car": {
          "name": "汽車",
          "steps": 3,
          "weight_limit": 80,
          "fuel_max": 60,
          "fuel_per_turn": 5,
          "durability": 90,
          "noise": 3,
          "engine": true,
          "damage_reduction": 0.3,
          "evasion": 0
        },
        "van": {
          "name": "箱型車",
          "steps": 2,
          "weight_limit": 110,
          "fuel_max": 60,
          "fuel_per_turn": 5,
          "durability": 60,
          "noise": 3,
          "engine": true,
          "damage_reduction": 0.3,
          "evasion": 0
        },
        "bus": {
          "name": "巴士",
          "steps": 2,
          "weight_limit": 160,
          "fuel_max": 100,
          "fuel_per_turn": 6,
          "durability": 180,
          "noise": 3,
          "engine": true,
          "damage_reduction": 0.3,
          "evasion": 0
        },
        "humvee": {
          "name": "軍用悍馬",
          "steps": 2,
          "weight_limit": 120,
          "fuel_max": 100,
          "fuel_per_turn": 5,
          "durability": 250,
          "noise": 3,
          "engine": true,
          "damage_reduction": 0.6,
          "evasion": 0
        }
      },
      "spawns": [
        {
          "type": "bicycle",
          "count": 3,
          "where": [
            "residential",
            "campus",
            "street",
            "riverside"
          ]
        },
        {
          "type": "motorcycle",
          "count": 3,
          "where": [
            "street",
            "residential",
            "market",
            "station"
          ]
        },
        {
          "type": "car",
          "count": 2,
          "where": [
            "street",
            "residential",
            "dock",
            "civic"
          ]
        },
        {
          "type": "van",
          "count": 1,
          "where": [
            "market",
            "electronics"
          ]
        },
        {
          "type": "bus",
          "count": 1,
          "where": [
            "station"
          ]
        },
        {
          "type": "humvee",
          "count": 1,
          "where": [
            "military"
          ]
        }
      ],
      "spawn_fuel": [
        0.3,
        0.8
      ]
    },
    professions: {
      "scavenger": {
        "name": "拾荒者",
        "unlocked": true,
        "passive": {
          "extra_cards": 1,
          "extra_slots": 4
        },
        "passive_text": "搜刮多抽 1 張，背包 +4 格",
        "skill": {
          "id": "intuition",
          "name": "直覺",
          "text": "看到相鄰格還沒被搜走的物品"
        },
        "kit": {
          "items": [
            [
              "small_backpack",
              1
            ],
            [
              "iron_pipe",
              1
            ]
          ]
        }
      },
      "courier": {
        "name": "外送員",
        "unlocked": true,
        "passive": {
          "vehicle_steps_bonus": 1,
          "fuel_multiplier": 0.5
        },
        "passive_text": "騎車移動 +1 格，機車油耗 −50%",
        "skill": {
          "id": "shortcut",
          "name": "抄小路",
          "text": "這回合移動不發出聲音，也不會被任何人發現"
        },
        "kit": {
          "vehicles": [
            {
              "type": "motorcycle",
              "fuel_ratio": 0.5
            }
          ]
        }
      },
      "police": {
        "name": "警察",
        "unlocked": true,
        "passive": {
          "pistol_hit_bonus": 0.15,
          "negotiation_bonus": 0.2
        },
        "passive_text": "手槍命中 +15%，談判 +20%（較容易說服對方、交易要價打八折）",
        "skill": {
          "id": "hands_up",
          "name": "舉起手來",
          "text": "讓眼前的 C～A 級 NPC（含同夥）投降，交出身上所有東西"
        },
        "kit": {
          "items": [
            [
              "pistol",
              1
            ],
            [
              "ammo_9mm",
              15
            ],
            [
              "police_vest",
              1
            ]
          ]
        }
      },
      "sniper": {
        "name": "狙擊手",
        "unlocked": false,
        "unlock_diamonds": 1,
        "passive": {
          "sniper_hit_bonus": 0.15
        },
        "passive_text": "狙擊命中 +15%",
        "skill": {
          "id": "one_shot",
          "name": "一擊必殺",
          "text": "下一次攻擊必定命中、傷害 ×2"
        },
        "kit": {
          "items": [
            [
              "sniper_rifle",
              1
            ],
            [
              "ammo_762",
              10
            ]
          ]
        }
      },
      "doctor": {
        "name": "醫生",
        "unlocked": false,
        "unlock_diamonds": 1,
        "passive": {
          "heal_multiplier": 1.5
        },
        "passive_text": "治療效果 +50%",
        "skill": {
          "id": "surgery",
          "name": "急救手術",
          "text": "立刻回復 60 HP、止血、治好骨折"
        },
        "kit": {
          "items": [
            [
              "first_aid",
              3
            ]
          ]
        }
      },
      "engineer": {
        "name": "工程師",
        "unlocked": false,
        "unlock_diamonds": 1,
        "passive": {
          "open_vault": true
        },
        "passive_text": "不用撬棍就能開中央銀行金庫，改裝載具",
        "skill": {
          "id": "modify",
          "name": "改裝",
          "text": "改裝身邊的載具：這場移動 +1 格、油箱加滿"
        },
        "kit": {
          "items": [
            [
              "crowbar",
              1
            ],
            [
              "repair_kit",
              1
            ]
          ]
        }
      }
    },
    shop: [
      {
        "id": "bandage",
        "price": 20,
        "level": 1
      },
      {
        "id": "first_aid",
        "price": 80,
        "level": 1
      },
      {
        "id": "med_kit",
        "price": 200,
        "level": 1
      },
      {
        "id": "oxygen",
        "price": 120,
        "level": 1
      },
      {
        "id": "fire_blanket",
        "price": 150,
        "level": 1
      },
      {
        "id": "ammo_9mm",
        "price": 60,
        "qty": 15,
        "level": 1
      },
      {
        "id": "ammo_556",
        "price": 200,
        "qty": 30,
        "level": 2
      },
      {
        "id": "ammo_762",
        "price": 150,
        "qty": 5,
        "level": 2
      },
      {
        "id": "ammo_12g",
        "price": 100,
        "qty": 5,
        "level": 1
      },
      {
        "id": "bat",
        "price": 50,
        "level": 1
      },
      {
        "id": "pistol",
        "price": 300,
        "level": 1
      },
      {
        "id": "shotgun",
        "price": 600,
        "level": 1
      },
      {
        "id": "rifle",
        "price": 1000,
        "level": 2
      },
      {
        "id": "sniper_rifle",
        "price": 1500,
        "level": 2
      },
      {
        "id": "crowbar",
        "price": 120,
        "level": 1
      },
      {
        "id": "cardboard_box",
        "price": 60,
        "level": 1
      },
      {
        "id": "smoke_grenade",
        "price": 150,
        "level": 1
      },
      {
        "id": "small_backpack",
        "price": 100,
        "level": 1
      },
      {
        "id": "tactical_backpack",
        "price": 400,
        "level": 1
      },
      {
        "id": "hiking_backpack",
        "price": 900,
        "level": 1
      },
      {
        "id": "police_vest",
        "price": 400,
        "level": 1
      },
      {
        "id": "helmet",
        "price": 200,
        "level": 1
      },
      {
        "id": "military_vest",
        "price": 1200,
        "level": 2
      },
      {
        "id": "dust_respirator",
        "price": 250,
        "level": 1
      },
      {
        "id": "wood_board",
        "price": 40,
        "level": 1
      },
      {
        "id": "aluminium_shield",
        "price": 300,
        "level": 1
      },
      {
        "id": "canned_food",
        "price": 10,
        "level": 1
      },
      {
        "id": "energy_drink",
        "price": 15,
        "level": 1
      },
      {
        "id": "bicycle",
        "kind": "vehicle",
        "name": "腳踏車",
        "price": 200,
        "level": 1
      }
    ],
    settings: {
      "player": {
        "hp": 100,
        "stamina": 100,
        "base_slots": 10
      },
      "stamina": {
        "search": 5,
        "rest_gain": 30
      },
      "start_gold": 500,
      "survivor_count": 7,
      "vault": {
        "item_weight_cap": 20,
        "overflow_sell_ratio": 0.7,
        "caps": {
          "1": 20,
          "2": 40
        }
      },
      "insurance": {
        "none": {
          "name": "不保險",
          "price": 0,
          "keep_ratio": 0,
          "cap": 0
        },
        "basic": {
          "name": "基本險",
          "price": 100,
          "keep_ratio": 0.3,
          "cap": 300
        },
        "standard": {
          "name": "標準險",
          "price": 300,
          "keep_ratio": 0.5,
          "cap": 1000
        },
        "premium": {
          "name": "高額險",
          "price": 800,
          "keep_ratio": 0.8,
          "cap": 3000,
          "requires_insurance_level": 2
        }
      },
      "survivors": [
        {
          "name": "阿傑",
          "personality": "merchant"
        },
        {
          "name": "老K",
          "personality": "raider"
        },
        {
          "name": "小雨",
          "personality": "rat"
        },
        {
          "name": "鐵頭",
          "personality": "raider"
        },
        {
          "name": "阿芳",
          "personality": "traitor"
        },
        {
          "name": "黑皮",
          "personality": "rat"
        },
        {
          "name": "阿明",
          "personality": "merchant"
        }
      ],
      "personalities": {
        "raider": {
          "label": "掠奪者",
          "search_chance": 0.3,
          "fire_chance": 0.8,
          "flee_hp": 20,
          "loadout": [
            [
              "pistol",
              1
            ],
            [
              "ammo_9mm",
              30
            ],
            [
              "bat",
              1
            ]
          ]
        },
        "traitor": {
          "label": "背叛者",
          "search_chance": 0.5,
          "fire_chance": 0.2,
          "flee_hp": 30,
          "loadout": [
            [
              "pistol",
              1
            ],
            [
              "ammo_9mm",
              15
            ]
          ]
        },
        "merchant": {
          "label": "商人",
          "search_chance": 0.5,
          "fire_chance": 0.2,
          "flee_hp": 40,
          "loadout": [
            [
              "bat",
              1
            ],
            [
              "first_aid",
              1
            ],
            [
              "watch",
              1
            ]
          ]
        },
        "rat": {
          "label": "老鼠",
          "search_chance": 0.8,
          "fire_chance": 0.1,
          "flee_hp": 60,
          "loadout": [
            [
              "iron_pipe",
              1
            ]
          ]
        }
      },
      "difficulty": {
        "easy": {
          "name": "簡單",
          "payout": 1,
          "enemy_damage": 0.8,
          "npc_count": 0.7,
          "aggression": 0.8
        },
        "normal": {
          "name": "中",
          "payout": 1.2,
          "enemy_damage": 1,
          "npc_count": 1,
          "aggression": 1
        },
        "hard": {
          "name": "難",
          "payout": 1.5,
          "enemy_damage": 1.25,
          "npc_count": 1.4,
          "aggression": 1.2
        }
      },
      "combat": {
        "base_detect": 0.6,
        "hide_stealth": 0.3,
        "observe_scout": 0.2,
        "vehicle_stealth": -0.2,
        "observe_reveal": 0.7,
        "busy_stealth": -0.15,
        "bot_vs_bot": 0.5,
        "ambush_hit": 0.2,
        "hidden_target_hit": -0.2,
        "vehicle_target_hit": -0.15,
        "no_stamina_hit": -0.2,
        "bash_hit": -0.1,
        "headshot": 0.1,
        "bleed_chance": 0.25,
        "bleed_damage": 4,
        "stamina_cost": 10,
        "flee_base": 0.5,
        "flee_per_step": 0.15,
        "flee_vehicle": 0.3,
        "flee_drop_chance": 0.5,
        "fist": {
          "name": "拳頭",
          "dmg": [
            5,
            10
          ],
          "hit": 0.9
        }
      },
      "upgrades": {
        "shop": {
          "name": "商店",
          "icon": "🏪",
          "start": 1,
          "costs": {
            "2": {
              "gold": 3000,
              "diamonds": 1
            }
          },
          "effects": {
            "1": "基本物資",
            "2": "軍規武器、5.56／7.62 彈匣、軍用背心"
          }
        },
        "insurance": {
          "name": "保險櫃台",
          "icon": "📄",
          "start": 1,
          "costs": {
            "2": {
              "gold": 2000,
              "diamonds": 1
            }
          },
          "effects": {
            "1": "基本險、標準險",
            "2": "解鎖高額險（保留 80%，上限 3000）"
          }
        },
        "vault": {
          "name": "金庫",
          "icon": "🔐",
          "start": 1,
          "costs": {
            "2": {
              "gold": 1500,
              "diamonds": 0
            }
          },
          "effects": {
            "1": "財物上限 20kg",
            "2": "財物上限 40kg"
          }
        },
        "intel": {
          "name": "情報室",
          "icon": "📡",
          "start": 0,
          "costs": {
            "1": {
              "gold": 2000,
              "diamonds": 1
            }
          },
          "effects": {
            "0": "未建造",
            "1": "開局就知道最終撤離點在哪個 3×3 區域"
          }
        }
      },
      "events": {
        "bombard": {
          "start": 8,
          "every": 5,
          "size": 2,
          "hit_chance": 0.6,
          "damage": 40,
          "vehicle_reduction": 0.5,
          "blanket_reduction": 0.5,
          "lava_chance": 0.3,
          "lava_turns": 2
        },
        "airdrop": {
          "turns": [
            12,
            24
          ],
          "items": [
            2,
            3
          ],
          "bot_interest": 0.5,
          "bot_range": 4
        }
      },
      "ruin": {
        "aftershock": 0.1,
        "damage": 15,
        "fracture": 0.3,
        "cooldown": 3,
        "close_hit_bonus": 0.2
      },
      "vending": {
        "drink": {
          "name": "飲料販賣機",
          "price": 10,
          "where": [
            "station"
          ],
          "items": [
            "water",
            "energy_drink",
            "canned_food"
          ],
          "icon": "🥤"
        },
        "medical": {
          "name": "醫療販賣機",
          "price": 50,
          "where": [
            "hospital"
          ],
          "items": [
            "bandage"
          ],
          "bonus": {
            "first_aid": 0.3
          },
          "icon": "💊"
        },
        "outcomes": {
          "normal": 80,
          "stuck": 10,
          "double": 5,
          "eat": 5
        },
        "smash": {
          "items": [
            2,
            4
          ],
          "noise": 3
        }
      },
      "blackmarket": {
        "locations": [
          "中央車站",
          "西町商圈",
          "師範夜市"
        ],
        "buy_markup": 1.5,
        "sell_ratio": 0.4,
        "stock": [
          "bandage",
          "first_aid",
          "med_kit",
          "fire_blanket",
          "ammo_9mm",
          "ammo_12g",
          "ammo_556",
          "pistol",
          "shotgun",
          "rifle",
          "police_vest",
          "helmet",
          "dust_respirator",
          "energy_drink",
          "tactical_backpack",
          "keycard",
          "cardboard_box",
          "smoke_grenade",
          "flashbang",
          "morphine",
          "crowbar"
        ]
      },
      "talk": {
        "mood": {
          "npc": {
            "wanderer": 0,
            "punk": -1,
            "thug": -1,
            "soldier": -2,
            "boss": -3
          },
          "survivor": {
            "raider": -1,
            "traitor": 1,
            "merchant": 1,
            "rat": 0
          }
        },
        "peace_at": 2,
        "ceasefire_at": 1,
        "hostile_at": -3,
        "truce_turns": 2,
        "per_turn": 2,
        "fire_per_mood": 0.15,
        "mute": [
          "dogs"
        ],
        "stubborn": [
          "boss"
        ],
        "trade": {
          "friendly": 0.8,
          "neutral": 1.2,
          "hostile": 1.6
        },
        "bribe_min": 30,
        "bribe_big": 500,
        "betray_chance": 0.15,
        "personas": {
          "wanderer": "被火山灰嚇壞、神智不太清楚的遊蕩者。害怕又多疑，說話顛三倒四；有人好好安撫、或給他水和食物，很快就會放下戒心。",
          "punk": "囂張的不良少年，想勒索路人的值錢東西。吃軟怕硬：被嚇唬、或真的拿到財物就會退讓；被瞧不起會暴怒。",
          "thug": "冷酷的暴徒，只認錢和武器。好處給夠才談，空口說白話只會讓他不耐煩。",
          "soldier": "奉命封鎖這一區的武裝殘兵，講紀律、說話簡短。聽到合理理由（撤離、受傷、平民）會考慮放行；挑釁或威脅只會讓他開槍。",
          "boss": "雲頂大樓保全隊長，死守頂樓直升機坪，不可能被說服停手，只會冷冷回應。",
          "raider": "想搶別人物資的倖存者，態度粗魯、試探你的底線；看到你比他強或給好處才會收手。",
          "traitor": "表面熱情友善、主動說要結伴同行的倖存者，其實心裡盤算著隨時背叛。說話很好聽。",
          "merchant": "精明的倖存者商人，樂意交易、會討價還價，不喜歡打架。",
          "rat": "膽小、只想活下去的倖存者，很容易被說服，但被嚇到會想逃。"
        }
      },
      "vault_lock": {
        "tool": "crowbar"
      }
    },
    npcs: [
      {
        "id": "wanderer",
        "name": "遊蕩者",
        "grade": "C",
        "hp": 40,
        "count": 4,
        "where": [
          "*"
        ],
        "aggression": 0.4,
        "flee_hp": 15,
        "items": [
          [
            "iron_pipe",
            1
          ]
        ],
        "loot": [
          [
            "gold",
            [
              10,
              50
            ],
            0.8
          ],
          [
            "canned_food",
            1,
            0.5
          ]
        ]
      },
      {
        "id": "punk",
        "name": "不良少年",
        "grade": "B",
        "hp": 60,
        "count": 2,
        "group": 2,
        "where": [
          "market"
        ],
        "aggression": 0.7,
        "flee_hp": 15,
        "items": [
          [
            "bat",
            1
          ]
        ],
        "loot": [
          [
            "gold",
            [
              20,
              80
            ],
            0.8
          ],
          [
            "gold_necklace",
            1,
            0.2
          ]
        ]
      },
      {
        "id": "dogs",
        "name": "野狗群",
        "grade": "B",
        "hp": 50,
        "count": 3,
        "where": [
          "park",
          "mountain"
        ],
        "aggression": 1,
        "scout": 0.2,
        "natural": {
          "name": "撕咬",
          "dmg": [
            12,
            18
          ],
          "hit": 0.8,
          "bleed": true
        },
        "items": [],
        "loot": []
      },
      {
        "id": "thug",
        "name": "暴徒",
        "grade": "A",
        "hp": 80,
        "count": 2,
        "where": [
          "*"
        ],
        "aggression": 0.8,
        "flee_hp": 20,
        "items": [
          [
            "pistol",
            1
          ],
          [
            "ammo_9mm",
            15
          ]
        ],
        "loaded": {
          "pistol": 8
        },
        "loot": [
          [
            "gold",
            [
              50,
              150
            ],
            1
          ],
          [
            "watch",
            1,
            0.2
          ]
        ]
      },
      {
        "id": "soldier",
        "name": "武裝殘兵",
        "grade": "AA",
        "hp": 120,
        "count": 2,
        "where": [
          "military"
        ],
        "aggression": 1,
        "items": [
          [
            "rifle",
            1
          ],
          [
            "military_vest",
            1
          ],
          [
            "ammo_556",
            30
          ]
        ],
        "loaded": {
          "rifle": 12
        },
        "loot": [
          [
            "gas_mask",
            1,
            0.5
          ],
          [
            "keycard",
            1,
            0.3
          ]
        ]
      },
      {
        "id": "boss",
        "name": "雲頂大樓保全隊長",
        "grade": "S",
        "hp": 200,
        "count": 1,
        "where": [
          "雲頂大樓"
        ],
        "aggression": 1,
        "fixed_count": true,
        "items": [
          [
            "shotgun",
            1
          ],
          [
            "ammo_12g",
            5
          ],
          [
            "police_vest",
            1
          ]
        ],
        "loaded": {
          "shotgun": 5
        },
        "loot": [
          [
            "diamond",
            1,
            1
          ],
          [
            "flare",
            1,
            1
          ]
        ]
      }
    ],
  };
})(typeof window !== "undefined" ? window : globalThis);
