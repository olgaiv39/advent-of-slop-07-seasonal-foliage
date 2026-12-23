export function randomSource(seed:number) {
  let state=seed>>>0;
  return () => {
    state=(state+0x6d2b79f5)>>>0;
    let value=Math.imul(state^(state>>>15),state|1);
    value^=value+Math.imul(value^(value>>>7),value|61);
    return ((value^(value>>>14))>>>0)/4294967296;
  };
}

export function normal(rng:()=>number) {
  return Math.sqrt(-2*Math.log(Math.max(Number.EPSILON,rng())))*Math.cos(2*Math.PI*rng());
}

/** Use seeded Fourier components for a smooth field in kilometre coordinates. */
export function spatialTexture(x:ArrayLike<number>,y:ArrayLike<number>,lengthKm:number,features:number,seed:number) {
  const rng=randomSource(seed), output=new Float64Array(x.length);
  const scale=Math.sqrt(2/features);
  for(let n=0;n<features;n++) {
    const fx=normal(rng)/lengthKm,fy=normal(rng)/lengthKm;
    const phase=rng()*2*Math.PI,weight=normal(rng)*scale;
    for(let i=0;i<output.length;i++) output[i]=output[i]!+weight*Math.cos(fx*x[i]!+fy*y[i]!+phase);
  }
  return output;
}
