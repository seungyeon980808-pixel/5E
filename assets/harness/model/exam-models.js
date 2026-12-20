// Keep saved numeric indices stable. Resolve family versions only after the live catalog arrives.
export function examModels(catalog=[]) {
  const newest=(family,floor)=>{
    const versions=catalog.flatMap(id=>{
      const m=/^gpt-(\d+)\.(\d+)-(sol|astra)$/.exec(id);
      return m&&m[3]===family?[[id,+m[1],+m[2]]]:[];
    }).filter(([,major,minor])=>major>6||major===6&&minor>=floor);
    return versions.sort((a,b)=>b[1]-a[1]||b[2]-a[2])[0]?.[0];
  };
  return [newest('sol',2),newest('astra',2),'anthropic/claude-opus-5-5','anthropic/claude-sonnet-5-5']
    .filter(id=>id&&catalog.includes(id));
}
