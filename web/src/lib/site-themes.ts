export type ThemeMode = "default" | "automatic" | "manual";
export type Setting = { mode: ThemeMode; month: number | null; revision: number; photo_order?: Record<string,string[]> };
export const original: Setting = { mode: "default", month: null, revision: 0 };
export const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function palette(name:string, phrase:string, paper:string, glow:string, accent:string, detail:string, ideas:string[]) {
  return {name, phrase, paper, glow, accent, detail, ideas};
}
export const themes = [
  palette("Fresh Start","new friends","#fbfdeb","#e0f2ba","#ffbf48","#497538",["Run & Coffee","Pottery & Chai","Photo Walk","Potluck Picnic"]),
  palette("Friends First","new bonds","#fff4f1","#ffdbde","#dd335c","#951742",["Supper Club","Pottery & Chai","Chai & Poetry","Boards & Chai"]),
  palette("Holi Social","more colour","#fffaf0","#ffe5a5","#ff4895","#0093b7",["Sip & Paint","Craft & Chill","Street Food Walk","Acoustic Jam"]),
  palette("Summer Club","mango days","#fff8d8","#bfeeed","#ffac0e","#018078",["Sunday Breakfast Club","Sketch Walk","Street Food Walk","Cooking Club"]),
  palette("Sunset Club","golden hours","#fff0e7","#ffd0ae","#ff7850","#933e38",["Photo Walk","Acoustic Jam","Salsa Social","Heritage Walk"]),
  palette("Monsoon Mood","rainy chai","#eff9fc","#b9e0eb","#ffca18","#147294",["Chai & Poetry","Book Swap","Street Food Walk","Silent Reading"]),
  palette("Slow Sundays","cosy plans","#f1f2ff","#d4d8ff","#597adb","#283e86",["Book Swap","Pottery & Chai","Home Cinema","Boards & Chai"]),
  palette("Friendship Club","your people","#f7edff","#fff3b4","#f584bd","#8350b4",["Craft & Chill","Boards & Chai","Potluck Picnic","Turf Showdown"]),
  palette("Creative Club","making art","#fff6e5","#f7d5a6","#d85c2b","#295990",["Tote Painting","Sip & Paint","Sketch Walk","Pottery & Chai"]),
  palette("Festive Nights","festive lights","#32132e","#691f43","#ffc04c","#ff8846",["Candle Making","Supper Club","Craft & Chill","Acoustic Jam"]),
  palette("Cosy Connections","cosy evenings","#fff5ea","#f4d5b7","#dd651b","#943612",["Run & Coffee","Bonfire Jam","Heritage Walk","Open Mic"]),
  palette("Christmas Club","Secret Santa","#fff9ec","#fee5cd","#cd2634","#216541",["Supper Club","Cake Painting","Chai & Poetry","Acoustic Jam"]),
];
export function indiaDate(time = Date.now()) {
  const date = new Date(time + 330 * 60000);
  const month = date.getUTCMonth()+1, year = date.getUTCFullYear();
  return {month, year, next: Date.UTC(year, month, 1) - 330 * 60000};
}
export function effective(setting:Setting, current:number) {
  return setting.mode === "automatic" ? current : setting.mode === "manual" ? setting.month : null;
}
export function valid(value:unknown): value is Setting {
  const v=value as Setting;
  return !!v && Number.isSafeInteger(v.revision) && v.revision>=0 &&
    (v.mode==="manual" ? Number.isInteger(v.month) && v.month!>=1 && v.month!<=12 :
      (v.mode==="default" || v.mode==="automatic") && v.month===null);
}
