// Nutrition science helpers: BMR, TDEE, macros, BMI, water, and food balancing.

const ACTIVITY_FACTORS = {
  sedentary: 1.2, // little/no exercise
  light: 1.375, // 1-3 days/week
  moderate: 1.55, // 3-5 days/week
  active: 1.725, // 6-7 days/week
  athlete: 1.9 // hard daily training / physical job
};

const GOAL_ADJUSTMENTS = {
  lose: -0.2, // 20% deficit
  maintain: 0,
  gain: 0.15 // 15% surplus
};

// Mifflin-St Jeor equation.
export function calcBMR({ sex, weightKg, heightCm, age }) {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

export function calcBMI({ weightKg, heightCm }) {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiCategory(bmi) {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export function buildPlan(input) {
  const { sex, weightKg, heightCm, age, activity, goal } = input;
  const bmr = calcBMR({ sex, weightKg, heightCm, age });
  const tdee = bmr * (ACTIVITY_FACTORS[activity] ?? 1.2);
  const targetCalories = tdee * (1 + (GOAL_ADJUSTMENTS[goal] ?? 0));

  // Protein scales with body weight and goal; higher for fat loss / muscle gain.
  const proteinPerKg = goal === 'lose' ? 2.0 : goal === 'gain' ? 1.8 : 1.6;
  const proteinG = proteinPerKg * weightKg;
  // Fat ~25% of calories.
  const fatG = (targetCalories * 0.25) / 9;
  // Carbs fill the remainder.
  const proteinCals = proteinG * 4;
  const fatCals = fatG * 9;
  const carbsG = Math.max(0, (targetCalories - proteinCals - fatCals) / 4);

  const bmi = calcBMI({ weightKg, heightCm });
  // Water: ~35 ml per kg of body weight.
  const waterL = (weightKg * 35) / 1000;

  return {
    bmr: round(bmr),
    tdee: round(tdee),
    targetCalories: round(targetCalories),
    proteinG: round(proteinG),
    carbsG: round(carbsG),
    fatG: round(fatG),
    fiberG: round(targetCalories / 1000 * 14), // ~14g fiber per 1000 kcal
    waterL: round(waterL, 1),
    bmi: round(bmi, 1),
    bmiCategory: bmiCategory(bmi)
  };
}

// Given a food's macro profile (per serving), recommend complementary foods
// that fill the gaps so the meal becomes more balanced.
export function suggestSupplements(food, allFoods) {
  const suggestions = [];
  const macroCals = food.protein * 4 + food.carbs * 4 + food.fat * 9 || 1;
  const proteinShare = (food.protein * 4) / macroCals;
  const carbShare = (food.carbs * 4) / macroCals;
  const fatShare = (food.fat * 9) / macroCals;

  const pick = (category, predicate, reason) => {
    const options = allFoods
      .filter((f) => f.id !== food.id && predicate(f))
      .sort((a, b) => b[category] - a[category])
      .slice(0, 3)
      .map((f) => f.name);
    if (options.length) suggestions.push({ reason, foods: options });
  };

  if (proteinShare < 0.25) {
    pick('protein', (f) => f.protein >= 8, 'Low in protein — add a protein source');
  }
  if (carbShare < 0.3 && food.category !== 'fat') {
    pick('carbs', (f) => f.carbs >= 15 && f.category !== 'fat', 'Low in carbs — add energy from whole grains or fruit');
  }
  if (food.fiber < 3) {
    pick('fiber', (f) => f.fiber >= 3, 'Low in fiber — add vegetables, legumes, or whole grains');
  }
  if (fatShare < 0.15) {
    pick('fat', (f) => f.fat >= 5 && (f.category === 'fat' || f.category === 'nuts' || f.category === 'fruit'), 'Low in healthy fats — add nuts, avocado, or olive oil');
  }

  return suggestions;
}

function round(n, dp = 0) {
  const m = 10 ** dp;
  return Math.round(n * m) / m;
}
