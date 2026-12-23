import type { Grid, Terrain } from './data.js';

export type Geometry = {grid:Grid; rows:number; columns:number; size:number; xKm:Float64Array; yKm:Float64Array};
export function geometry(grid:Grid):Geometry {
  const [rows,columns]=grid.shape_rows_cols,[west,south,east,north]=grid.bounds;
  if(grid.crs!=='EPSG:4326'||!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||columns<1||
    !grid.bounds.every(Number.isFinite)||west>=east||south>=north || south< -90 || north>90 || west< -180 || east>180)
    throw new Error('Invalid simulation grid');
  const width=111.32*(east-west)*Math.cos((south+north)*Math.PI/360);
  const height=110.9*(north-south),size=rows*columns;
  return {grid,rows,columns,size,xKm:Float64Array.from({length:size},(_,i)=>(i%columns+.5)*width/columns),
    yKm:Float64Array.from({length:size},(_,i)=>(Math.floor(i/columns)+.5)*height/rows)};
}

/** Incidence parameter: north-facing slopes receive greater potential insolation here. */
export function northExposure(slope:number|null, aspect:number|null) {
  return slope===null||aspect===null?0:Math.sin(slope*Math.PI/180)*Math.cos(aspect*Math.PI/180);
}

export function aggregateTerrain(source:Terrain,destination:Geometry) {
  const from=geometry(source.grid);
  if(!source.grid.bounds.every((v,i)=>v===destination.grid.bounds[i])) throw new Error('Static and optical grids use different extents');
  const layers=[source.elevation_m,source.slope_deg,source.aspect_deg,source.vegetation_cover_2021,source.shrubland_cover_2021];
  if(layers.some(layer=>layer.length!==from.size)) throw new Error('Invalid terrain array shape');
  const valueLayers=[source.elevation_m,source.slope_deg,source.aspect_deg.map((a,i)=>northExposure(source.slope_deg[i]!,a)),
    source.vegetation_cover_2021,source.shrubland_cover_2021];
  const out=valueLayers.map(()=>new Float32Array(destination.size));
  for(let i=0;i<destination.size;i++) {
    const r=Math.floor(i/destination.columns), c=i%destination.columns;
    const top=r*from.rows/destination.rows,bottom=(r+1)*from.rows/destination.rows;
    const left=c*from.columns/destination.columns,right=(c+1)*from.columns/destination.columns;
    const weights=new Float64Array(valueLayers.length),sums=new Float64Array(valueLayers.length);
    for(let y=Math.floor(top);y<Math.ceil(bottom);y++) for(let x=Math.floor(left);x<Math.ceil(right);x++) {
      const overlap=(Math.min(bottom,y+1)-Math.max(top,y))*(Math.min(right,x+1)-Math.max(left,x));
      const at=y*from.columns+x;
      for(let k=0;k<valueLayers.length;k++) {
        const v=valueLayers[k]![at];
        if(v!==null&&v!==undefined&&Number.isFinite(v)) { sums[k]=sums[k]!+overlap*v; weights[k]=weights[k]!+overlap; }
      }
    }
    out.forEach((v,k)=>{v[i]=weights[k]!>0?sums[k]!/weights[k]!:NaN;});
  }
  const [elevation,slope,exposure,cover,shrub]=out;
  return {elevation:elevation!,slope:slope!,exposure:exposure!,cover:cover!,shrub:shrub!};
}
