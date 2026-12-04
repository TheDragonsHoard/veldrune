/**
 * Rough typical US grocery prices, in cents per 100 g, for the built-in foods
 * (nutrition/foods.ts, by key). They're only a fallback for costing recipes:
 * the household's own prices (shopping list and receipts) always come first,
 * and anything costed this way is labelled as an estimate. Rounded from
 * everyday store-brand prices in late 2026; spices assume a small jar.
 * Loaded with the foods, on demand.
 */
export const TYPICAL_CENTS_PER_100G: Record<string, number> = {
    // Flour, grains, bread
    all_purpose_flour: 18, whole_wheat_flour: 30, bread_flour: 25, cornmeal: 40, cornstarch: 70,
    white_rice: 30, cooked_rice: 10, brown_rice: 40, cooked_brown_rice: 13, rolled_oats: 45,
    pasta: 40, cooked_pasta: 16, egg_noodles: 60, rice_noodles: 70, quinoa: 110, cooked_quinoa: 35, couscous: 90,
    breadcrumbs: 85, bread: 75, whole_wheat_bread: 85, flour_tortilla: 70, corn_tortilla: 50, hamburger_bun: 85, pita: 90,
    saltine_crackers: 90, graham_crackers: 110, tortilla_chips: 110, pizza_dough: 70, pie_crust: 120, puff_pastry: 200,
    // Sugar and sweet things
    sugar: 25, brown_sugar: 35, powdered_sugar: 45, honey: 160, maple_syrup: 300, molasses: 120, corn_syrup: 90,
    chocolate_chips: 180, dark_chocolate: 300, cocoa_powder: 350, vanilla_extract: 2000, jam: 120, marshmallows: 100, vanilla_ice_cream: 90,
    // Leavening and salt
    baking_soda: 50, cream_of_tartar: 1500, baking_powder: 120, salt: 15, kosher_salt: 30, active_dry_yeast: 600, gelatin: 800,
    // Fats and oils
    butter: 110, unsalted_butter: 110, margarine: 70, olive_oil: 120, vegetable_oil: 45, coconut_oil: 150, sesame_oil: 250,
    shortening: 80, lard: 70, mayonnaise: 90,
    // Milk, cream, cheese, eggs
    whole_milk: 10, '2_milk': 10, skim_milk: 10, heavy_cream: 55, half_and_half: 40, sour_cream: 60, plain_yogurt: 45, greek_yogurt: 75,
    buttermilk: 25, evaporated_milk: 45, sweetened_condensed_milk: 70, cream_cheese: 100, cheddar_cheese: 110, mozzarella: 100,
    parmesan: 220, feta: 180, goat_cheese: 300, ricotta: 70, cottage_cheese: 65, swiss_cheese: 180, blue_cheese: 250,
    egg: 70, egg_white: 80, egg_yolk: 90, almond_milk: 18, oat_milk: 25, soy_milk: 20, coconut_milk: 70,
    // Meat and fish
    chicken_breast: 90, chicken_thigh: 75, chicken: 45, cooked_chicken: 140, ground_beef: 120, lean_ground_beef: 150, beef: 260,
    beef_chuck: 160, pork: 90, pork_shoulder: 65, ground_pork: 100, bacon: 160, sausage: 130, ham: 120, hot_dogs: 90, pepperoni: 200,
    ground_turkey: 110, deli_turkey: 220, lamb: 260, salmon: 230, white_fish: 200, shrimp: 250, tuna: 110, tuna_steak: 450,
    canned_salmon: 220, anchovies: 600,
    // Beans, tofu, nuts, seeds
    black_beans: 25, kidney_beans: 25, chickpeas: 30, dried_beans: 40, lentils: 40, cooked_lentils: 30, refried_beans: 30, tofu: 60,
    peanut_butter: 80, almond_butter: 230, almonds: 200, walnuts: 200, pecans: 330, peanuts: 90, cashews: 230, pine_nuts: 600,
    sesame_seeds: 250, chia_seeds: 200, flaxseed: 120, sunflower_seeds: 120, shredded_coconut: 150, raisins: 110, dried_cranberries: 130,
    // Vegetables
    onion: 30, green_onion: 100, shallot: 180, garlic: 180, leek: 120, carrot: 30, celery: 35, bell_pepper: 90, jalape_o: 70,
    tomato: 70, cherry_tomatoes: 120, canned_tomatoes: 30, tomato_paste: 70, tomato_sauce: 30, marinara: 70, salsa: 90,
    potato: 22, frozen_hash_browns: 50, sweet_potato: 33, broccoli: 70, cauliflower: 60, spinach: 170, kale: 110, lettuce: 75,
    cabbage: 22, zucchini: 50, cucumber: 40, eggplant: 45, mushrooms: 130, green_beans: 70, peas: 60, corn: 50, edamame: 90,
    asparagus: 120, avocado: 90, brussels_sprouts: 100, butternut_squash: 45, pumpkin: 50, beets: 55, radishes: 80,
    artichoke_hearts: 180, olives: 180, capers: 500, pickles: 70, sauerkraut: 80, ginger: 110, mixed_vegetables: 55, water_chestnuts: 90,
    // Fruit
    apple: 45, applesauce: 45, apple_juice: 12, banana: 15, lemon: 80, lemon_juice: 60, lime: 80, lime_juice: 60, lemon_zest: 300,
    orange: 40, orange_juice: 20, strawberries: 90, blueberries: 180, raspberries: 270, mixed_berries: 130, cranberries: 90,
    cranberry_sauce: 60, grapes: 70, pineapple: 25, mango: 60, peach: 60, pear: 50, cherries: 140, watermelon: 15, dates: 180, kiwi: 70,
    // Broth, sauces, condiments
    chicken_broth: 12, low_sodium_chicken_broth: 14, vegetable_broth: 12, beef_broth: 12, bouillon: 500, cream_of_mushroom_soup: 50,
    soy_sauce: 60, low_sodium_soy_sauce: 70, fish_sauce: 120, worcestershire_sauce: 120, hot_sauce: 150, ketchup: 40, mustard: 60,
    dry_mustard: 600, vinegar: 15, balsamic_vinegar: 120, barbecue_sauce: 50, teriyaki_sauce: 100, hoisin_sauce: 120, oyster_sauce: 110,
    miso: 160, tahini: 200, pesto: 300, hummus: 140, ranch_dressing: 90, enchilada_sauce: 60, curry_paste: 300, alfredo_sauce: 90, gravy: 60,
    // Herbs and spices
    black_pepper: 800, cumin: 700, paprika: 700, chili_powder: 700, cayenne: 800, cinnamon: 600, nutmeg: 1500, garlic_powder: 600,
    onion_powder: 600, ground_ginger: 900, turmeric: 700, curry_powder: 900, oregano: 1200, italian_seasoning: 1200, fresh_basil: 1000,
    taco_seasoning: 400, nutritional_yeast: 400,
    // Drinks and alcohol
    white_wine: 50, beer: 30, bourbon: 150, coffee: 3, instant_coffee: 1500,
};
