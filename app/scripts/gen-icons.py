# Figma icon/* SVG(assets/figma/icons, download_assets로 받은 것) → src/icons.tsx.
# 사용: cd app && python3 scripts/gen-icons.py
# 아이콘은 단색이라 stroke·fill 색을 color 하나로 바꾼다. 파일 이름(확장자 뺀 것)이 아이콘 이름이다.
import re, sys, pathlib, xml.etree.ElementTree as ET
root = pathlib.Path(__file__).resolve().parent.parent
src, out = root / 'assets/figma/icons', root / 'src/icons.tsx'
NS='{http://www.w3.org/2000/svg}'
entries=[]
for f in sorted(src.glob('*.svg')):
    t=ET.parse(f).getroot()
    vb=t.get('viewBox'); shapes=[]
    # 첫 색이 아이콘 색(color)이다. 두 번째 색이 있는 아이콘(체크된 상자의 흰 체크 등)은 그 색을 그대로 둔다.
    paints=[v for el in t.iter() for k,v in el.attrib.items() if k in ('stroke','fill') and v!='none']
    # logo-*는 공급자 로고라 색을 바꾸지 않는다(모든 색을 그대로 둔다).
    main=None if f.stem.startswith('logo-') else (paints[0] if paints else None)
    # 클립 경로 같은 정의(defs·clipPath·mask) 안의 모양은 그리지 않는다(icon/globe의 흰 rect).
    def drawn(node):
        for child in node:
            if child.tag.replace(NS,'') in ('defs','clipPath','mask'): continue
            yield child
            yield from drawn(child)
    for el in drawn(t):
        tag=el.tag.replace(NS,'')
        if tag not in ('path','circle','rect','line','ellipse','polyline','polygon'): continue
        a={k:v for k,v in el.attrib.items() if k not in ('id',)}
        props=[]
        for k,v in a.items():
            if k in ('stroke','fill'):
                props.append('%s="none"'%k if v=='none' else ('%s={color}'%k if v==main else '%s="%s"'%(k,v))); continue
            key=re.sub(r'-([a-z])', lambda m:m.group(1).upper(), k)
            props.append(f'{key}="{v}"')
        if tag=='path' and 'fill' not in a: props.append('fill="none"')
        shapes.append((tag[0].upper()+tag[1:], ' '.join(props)))
    entries.append((f.stem, vb, shapes))
tags=sorted({s[0] for e in entries for s in e[2]})
lines=["// 생성 파일: Figma icon/* 레이어(download_assets SVG)를 react-native-svg로 옮겼다. 손으로 고치지 말고 다시 생성한다.",
"// 아이콘은 단색이라 stroke·fill 색을 color 하나로 받는다. 크기를 주지 않으면 Figma 레이어 크기(viewBox)로 그린다.",
f"import Svg, {{ {', '.join(tags)} }} from 'react-native-svg';","",
"const ICONS = {"]
for name,vb,shapes in entries:
    w=vb.split()[2]
    lines.append(f"  '{name}': {{ size: {w}, draw: (color: string) => (<>")
    for tag,p in shapes: lines.append(f"    <{tag} {p} />")
    lines.append("  </>) },")
lines+=["};","","export type IconName = keyof typeof ICONS;","",
"/** color는 단색 아이콘의 색이다. logo-* 로고는 제 색을 그대로 쓴다. */",
"export function Icon({ name, color = 'currentColor', size }: { name: IconName; color?: string; size?: number }) {",
"  const icon = ICONS[name];",
"  const s = size ?? icon.size;",
"  return (",
"    <Svg width={s} height={s} viewBox={`0 0 ${icon.size} ${icon.size}`} accessible={false}>",
"      {icon.draw(color)}",
"    </Svg>",
"  );","}",""]
out.write_text('\n'.join(lines))
print(len(entries),'icons')
