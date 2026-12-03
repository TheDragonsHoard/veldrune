/**
 * Nutrition maths (amounts to grams, matching, totals, % Daily Value). One
 * copy, in supabase/functions/_shared so the nutrition-lookup Edge Function
 * reads USDA's answers the same way.
 */
export * from '../../../supabase/functions/_shared/nutritionMath.ts';
