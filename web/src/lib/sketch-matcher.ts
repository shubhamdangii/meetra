type Point = [number, number];
const sketches: Record<string, Point[][]> = {
  Sun: [[[22,50],[30,30],[50,22],[70,30],[78,50],[70,70],[50,78],[30,70],[22,50]],[[50,0],[50,16]],[[50,84],[50,100]],[[0,50],[16,50]],[[84,50],[100,50]],[[12,12],[24,24]],[[88,12],[76,24]],[[12,88],[24,76]],[[88,88],[76,76]]],
  House: [[[5,45],[50,4],[95,45],[95,96],[5,96],[5,45],[95,45]],[[40,96],[40,70],[60,70],[60,96]]],
  Umbrella: [[[5,50],[13,27],[30,13],[50,9],[70,13],[87,27],[95,50],[5,50]],[[50,50],[50,87],[58,97],[70,94]]],
  Tree: [[[48,96],[48,58],[25,58],[10,47],[14,28],[29,20],[41,5],[61,7],[75,22],[89,28],[92,46],[77,60],[60,58],[60,96]]],
  Fish: [[[8,50],[25,30],[50,21],[68,31],[78,48],[97,27],[97,73],[78,52],[65,69],[45,79],[23,69],[8,50]],[[29,45],[30,46]]]
};
function sample(lines: Point[][]): Point[] {
  const points=lines.flat(); const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),d=Math.max(Math.max(...xs)-x,Math.max(...ys)-y,1);
  const cx=(Math.max(...xs)+x)/2,cy=(Math.max(...ys)+y)/2;
  return lines.flatMap(line=>line.flatMap((p,i)=>{
    const q=line[Math.max(0,i-1)];
    const count=Math.max(1,Math.ceil(Math.hypot(p[0]-q[0],p[1]-q[1])/d*30));
    return Array.from({length:count}, (_,step): Point=>{const t=(step+1)/count;return [(q[0]+(p[0]-q[0])*t-cx)/d,(q[1]+(p[1]-q[1])*t-cy)/d];});
  }));
}
const templates=Object.entries(sketches).map(([name,lines])=>({name,ref:sample(lines)}));
export const sketchTopics = Object.keys(sketches);

export function sketchGuess(lines: Point[][]) {
  const points=sample(lines);
  const average=(a: Point[],b: Point[])=>a.reduce((sum,[x,y])=>sum+Math.sqrt(b.reduce((best,[u,v])=>Math.min(best,(x-u)**2+(y-v)**2),Infinity)),0)/a.length;
  const ranked=templates.map(({name,ref})=>[name,(average(points,ref)+average(ref,points))/2] as const).sort((a,b)=>a[1]-b[1]);
  return ranked[0][1]<.12?ranked[0][0]:null;
}
