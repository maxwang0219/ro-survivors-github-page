"""Extend fixed-colour RO hairstyle assets using existing indexed colour ramps.

No sprite geometry, original row, IDs or skin/eye ramps are changed.
Rows 1–8 use the game's existing dye ordering; additional hair highlights
retain their relative lightness. Run once against the unmodified palette set.
"""
from pathlib import Path
import json
import re
import numpy as np
from PIL import Image

ASSETS=Path(__file__).resolve().parents[1]/"ro-survivors-frontend-2026-12-02"/"assets"
# Primary hair ramp and deliberate supplementary hair highlights/locks.
# The native face ramp (128–135) is excluded even on multi-toned styles.
M={43:[112],44:[112],45:[112],46:[112],47:[40],48:[112],49:[40],50:[168],51:[40],52:[112],53:[112],54:[112],55:[40],56:[8,112,216,192],57:[112,216],58:[112],59:[200,88],60:[96,112,88,8,120],61:[112],62:[112],63:[112],64:[112]}
F={43:[112],44:[112],45:[112],46:[112],47:[112],48:[8,216,112],49:[112],50:[8],51:[112],52:[112],53:[112],54:[112],55:[112],56:[40],57:[112],58:[112],59:[40],60:[112],61:[192],62:[112],63:[72],64:[8,216,168],65:[112],66:[112],67:[120,216,112],68:[112],69:[112],70:[112],71:[112,8],72:[88,8,120,200,192],73:[112],74:[112],75:[112],76:[112],77:[112],78:[112],79:[112],80:[40,56],81:[112,40],82:[120,112],83:[232,192]}
def light(rgb):
    return np.dot(rgb,[.299,.587,.114])
def main():
    manifest_path=ASSETS/'manifest.json'
    manifest_text=manifest_path.read_text()
    manifest=json.loads(manifest_text)
    total=0
    for gender,styles in [('m',M),('f',F)]:
        reference=np.array(Image.open(ASSETS/'parts'/f'head_1_{gender}.pal.png').convert('RGBA'))
        base=216 if gender=='m' else 48
        target=reference[:,base:base+8,:3].astype(float)
        # For the 8 native colour choices, keep a complete 8-shade ramp.
        for number,groups in styles.items():
            entry=manifest['characters']['heads'][gender][str(number)]
            path=ASSETS/entry['json']
            meta=json.loads(path.read_text())
            palette_path=path.parent/meta['palette']
            original=np.array(Image.open(palette_path).convert('RGBA'))[0]
            atlas=np.array(Image.open(path.parent/meta['image']).convert('RGBA'))
            used=set(map(int,np.unique(atlas[:,:,0][atlas[:,:,3]>0])))
            out=np.repeat(original[None,:,:],9,axis=0)
            primary=groups[0]
            main_light=np.array([light(c[:3]) for c in original[primary:primary+8]])
            # Preserve existing base row and every unselected palette index.
            for r in range(1,9):
                for group in groups:
                    for j in range(8):
                        i=group+j
                        if i not in used: continue
                        old=original[i,:3].astype(float)
                        if group==primary:
                            out[r,i,:3]=target[r,j]
                        else:
                            # Match the brightness of an existing hair highlight
                            # to its nearest primary shade, preserving its contrast.
                            k=int(np.argmin(abs(main_light-light(old))))
                            delta=np.clip((light(old)-main_light[k])*.65,-30,30)
                            out[r,i,:3]=np.clip(target[r,k]+delta,0,255).astype(np.uint8)
            assert np.array_equal(out[0],original)
            assert np.array_equal(out[:,128:136],np.repeat(original[None,128:136],9,axis=0))
            changed=sorted(set(used).intersection(i for group in groups for i in range(group,group+8)))
            assert changed
            for r in range(1,9):
                # Some fixed-colour styles already use the first native dye.
                # Keep the original, and give the duplicate a subtle distinct tone.
                if any(np.array_equal(out[r,changed],out[k,changed]) for k in range(r)):
                    out[r,changed,:3]=np.clip(out[r,changed,:3].astype(float)*.88,0,255).astype(np.uint8)
            assert len({out[r,changed].tobytes() for r in range(9)})==9, (gender,number)
            Image.fromarray(out,'RGBA').save(palette_path,optimize=True)
            meta['palettes']=entry['palettes']=9
            pattern=rf'("json"\s*:\s*"parts/head_{number}_{gender}\.json"\s*,\s*"palettes"\s*:\s*)[19]'
            manifest_text, count=re.subn(pattern,r'\g<1>9',manifest_text)
            assert count==1
            path.write_text(json.dumps(meta,separators=(',',':'),ensure_ascii=False))
            total+=1
    manifest_path.write_text(manifest_text)
    print(f'Expanded {total} hairstyle palettes: 9 rows each.')
if __name__=='__main__': main()
