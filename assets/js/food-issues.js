// Feedback options shown on the "What went wrong?" screen, per food item.
// Source: "Canteen System Feedback.xlsx" (Sheet2) — Session / Category / Item Name / Issue Description 1-4.
// To add or change an item, edit this list; names are matched against the day's menu
// ignoring case, spaces, punctuation and common spelling variants (Idli/Idly, Biryani/Biriyani…).
const FOOD_ISSUES = [
  { session: 'Dinner',         category: 'Rice',       item: 'Aintharisi Pongal',      issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Arisi Paruppu Sadham',   issues: ['Low Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Fruit',      item: 'Banana',                 issues: ['Not Ripened', 'Over Ripened', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Pieces',     item: 'Chappathi',              issues: ['Dry', 'Hard', 'Not Toasted Properly', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Condiments', item: 'Chutney',                issues: ['Spoiled', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Rice',       item: 'Curd Rice',              issues: ['Sour', 'Low Curd Content', 'Salty', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Pieces',     item: 'Egg',                    issues: ['Not Boiled', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Starter',    item: 'Fruit Salad',            issues: ['Spoiled', 'Watery', 'Big Pieces', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Condiments', item: 'Gravy',                  issues: ['Salty', 'Spicy', 'Watery', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Pieces',     item: 'Idiyappam',              issues: ['Not Fresh', 'High Sour Content', 'Hard', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Pieces',     item: 'Idli',                   issues: ['Not Boiled', 'High Sour Content', 'Hard', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Pieces',     item: 'Kal Dosa',               issues: ['Dry', 'High Sour Content', 'Hard', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Dessert',    item: 'Kesari',                 issues: ['Oily', 'Dry', 'High Sweet Content', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Spread',     item: 'Khichdi',                issues: ['Over Oil Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Condiments', item: 'Kulambu',                issues: ['Oily', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Kushka',                 issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Lemon Rice',             issues: ['Low Vegetable Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Spread',     item: 'Lemon Sevai',            issues: ['Spoiled', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Mint Rice',              issues: ['Low Mint Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Pieces',     item: 'Parotta',                issues: ['Dry', 'Hard', 'Thicker', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Dessert',    item: 'Payasam',                issues: ['Watery', 'High Sweet Content', 'Thicker', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Rice',       item: 'Pongal',                 issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Pieces',     item: 'Poori',                  issues: ['Dry', 'Hard', 'Too Oily', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Condiments', item: 'Poriyal',                issues: ['Undercooked', 'Overcooked', 'Salty', 'Spicy'] },
  { session: 'Lunch',          category: 'Condiments', item: 'Rasam',                  issues: ['Watery', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Rice',       item: 'Rice',                   issues: ['Undercooked', 'Overcooked', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Condiments', item: 'Sambar',                 issues: ['Salty', 'Spicy', 'Watery', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Sambar Sadham',          issues: ['Low Vegetable Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Soya Biriyani',          issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Starter',    item: 'Sprouts',                issues: ['Hard', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Dessert',    item: 'Sweet',                  issues: ['Oily', 'High Sweet Content', 'Thicker', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Condiments', item: 'Thuvaiyal',              issues: ['Spoiled', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Condiments', item: 'Tiffin Sambar',          issues: ['Watery', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Tomato Rice / Biriyani', issues: ['Low Vegetable Content', 'Salty', 'Spicy', 'Others - Please Specify'], aliases: ['Tomato Rice', 'Tomato Biriyani'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Veg Biriyani',           issues: ['Low Vegetable Content', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch & Dinner', category: 'Rice',       item: 'Veg Pulao',              issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Starter',    item: 'Veg Salad',              issues: ['Spoiled', 'Watery', 'Big Pieces', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Spread',     item: 'Veg Semiya',             issues: ['Dry', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Lunch',          category: 'Soup',       item: 'Veg Soup',               issues: ['Watery', 'Salty', 'Spicy', 'Others - Please Specify'] },
  { session: 'Dinner',         category: 'Spread',     item: 'Wheat Upma',             issues: ['Over Oil Content', 'Salty', 'Spicy', 'Others - Please Specify'] }
];

// The free-text option: tapping it opens the on-screen keyboard (see index.html)
const OTHER_ISSUE = 'Others - Please Specify';

// Used for menu items that are not in the list above
const DEFAULT_FOOD_ISSUES = ['Salty', 'Too Spicy', 'Undercooked', 'Overcooked', 'Not Fresh', 'Too Oily', 'Others - Please Specify'];

// Normalises a food name so "Idli", "IDLY ", "Veg Biryani" and "veg biriyani" all match
function normaliseFoodName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/biryani|biriyani|briyani/g, 'biriyani')
    .replace(/idli|idly/g, 'idly')
    .replace(/gravy|gravey/g, 'gravey')
    .replace(/tiffin|tiffen/g, 'tiffen')
    .replace(/kuzhambu|kozhambu|kulambu/g, 'kulambu')
    .replace(/chapathi|chapati|chappathi|chapatti/g, 'chappathi')
    .replace(/kesari|kesary/g, 'kesary')
    .replace(/khichdi|kichadi|kitchadi/g, 'kitchadi')
    .replace(/sadam|sadham|satham/g, 'sadham');
}

const FOOD_ISSUES_INDEX = (() => {
  const index = new Map();
  FOOD_ISSUES.forEach(entry => {
    [entry.item, ...(entry.aliases || [])].forEach(name => index.set(normaliseFoodName(name), entry.issues));
  });
  return index;
})();

// Returns the feedback options for one menu item
function getFoodIssues(menuItemName) {
  return FOOD_ISSUES_INDEX.get(normaliseFoodName(menuItemName)) || DEFAULT_FOOD_ISSUES;
}
