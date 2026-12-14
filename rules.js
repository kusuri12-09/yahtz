(function(root){
  function score(dice, category) {
    const counts=Array(7).fill(0); dice.forEach(v=>counts[v]++);
    const sum=dice.reduce((a,b)=>a+b,0), groups=counts.slice(1), unique=new Set(dice);
    if(category<6) return counts[category+1]*(category+1);
    if(category===6) return sum;
    if(category===7) return Math.max(...groups)>=4?sum:0;
    if(category===8) return groups.includes(3)&&groups.includes(2)?sum:0;
    if(category===9) return [[1,2,3,4],[2,3,4,5],[3,4,5,6]].some(run=>run.every(v=>unique.has(v)))?15:0;
    if(category===10) return unique.size===5&&(!unique.has(1)||!unique.has(6))?30:0;
    return groups.includes(5)?50:0;
  }
  function totals(scores){const upper=scores.slice(0,6).reduce((a,b)=>a+(b??0),0);return {upper,bonus:upper>=63?35:0,total:scores.reduce((a,b)=>a+(b??0),0)+(upper>=63?35:0)};}
  if(typeof module!=='undefined') module.exports={score,totals}; else root.Yacht={score,totals};
})(globalThis);
