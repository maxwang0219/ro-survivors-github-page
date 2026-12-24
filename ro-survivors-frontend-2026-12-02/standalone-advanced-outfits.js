import { glastAdvancement } from "./standalone-glast-heim-story.js";

export function advancedOutfit(job, gender) {
  if (typeof job !== "string" || (gender !== "m" && gender !== "f")) return undefined;
  const body = job.endsWith("_peco") ? job.slice(0, -5) : job;
  const next = glastAdvancement({ job: body, look: { gender } });
  // Awakened classes keep their own outfit.
  return next?.awakening ? undefined : next?.id;
}

export function advancedAppearance(job, gender, bodies) {
  const id = advancedOutfit(job, gender);
  if (!id) return {};
  const bodyJob = job.endsWith("_peco") ? `${id}_peco` : id;
  return bodies[bodyJob]?.[gender]?.json ? { bodyJob } : {};
}

// Advanced outfits often ship only the original four rows. Reuse their
// changing palette entries as a cloth mask, leaving fixed details untouched.
export function outfitPalette(path, palette, row, dyes) {
  const {data,height} = palette;
  const stride = 256 * 4;
  const offset = Math.min(Math.max(0,row),height-1) * stride;
  const original = data.subarray(offset,offset+stride);
  if (row < height || !path.startsWith("parts/body_")) return original;
  const target = dyes?.find(dye=>dye.row===row)?.rgb;
  if (!target) return original;
  const result = data.slice(0,stride);
  const priest = height === 1 && path.startsWith("parts/body_high_priest_");
  for (let index=1; index<256; index++) {
    const i=index*4;
    // The high priest has a single palette with two robe colour ramps.
    let cloth = priest && ((index>=16 && index<=23) || (index>=48 && index<=55));
    for (let r=1; r<Math.min(height,4) && !cloth; r++) {
      const j=i+r*stride;
      cloth = data[i]!==data[j] || data[i+1]!==data[j+1] || data[i+2]!==data[j+2];
    }
    if (!cloth) continue;
    const light=(data[i]*.299+data[i+1]*.587+data[i+2]*.114)/255;
    for (let channel=0;channel<3;channel++) {
      const mid=target[channel];
      result[i+channel]=Math.round(light<.5 ? mid*light*2 : mid+(255-mid)*(light*2-1));
    }
  }
  return result;
}
