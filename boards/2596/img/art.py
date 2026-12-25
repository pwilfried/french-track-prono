# Draws the e-mail pictures (PNG at 2x: Gmail shows no inline SVG).
import re,random,os
import subprocess,json,sys
D=os.path.dirname(os.path.abspath(__file__))
src=open('/mnt/project-files/maquettes/classement-profil/Animal.dc.html').read()
def head(k):
    return re.search(r'is%s \}\}"[^>]*>\s*<g>(.*?)</g>\s*</sc-if>'%k,src,re.S).group(1)
hare=re.sub(r'<svg[^>]*>|</svg>','',open(D+'/img/hare.svg').read())
def crowd(y0,rows,seed=3):
    r=random.Random(seed);o=''
    for j in range(rows):
        for i in range(44):
            if r.random()<.78:o+=f'<circle cx="{i*14+(j%2)*7}" cy="{y0+j*13}" r="4.2" fill="{r.choice(["#3E68A6","#7E9CC9","#2B5796","#C9803F","#2B5796"])}"/>'
    return o
def lanes(y0,y1,n):
    s=f'<rect y="{y0}" width="600" height="{y1-y0}" fill="#C24A33"/>'
    for i in range(n+1): s+=f'<rect y="{y0+(y1-y0-4)*i/n:.0f}" width="600" height="4" fill="#fff"/>'
    return s
def checker(x,y0,y1,c=2,s=13):
    o=''
    for i in range(c):
        for j in range(int((y1-y0)/s)+1):
            h=min(s,y1-y0-j*s)
            if h>0:o+=f'<rect x="{x+i*s}" y="{y0+j*s}" width="{s}" height="{h}" fill="{"#111214" if (i+j)%2 else "#fff"}"/>'
    return o
def bib(x,y,w,h,t,fs,gold=False):
    b='#FFC857' if gold else '#fff'
    return f'''<g><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="5" fill="{b}" stroke="#052B5C" stroke-width="2"/><rect x="{x+1}" y="{y+h-9}" width="{w-2}" height="8" rx="3" fill="#E03020"/>
<text x="{x+w/2}" y="{y+h/2-3}" dominant-baseline="central" text-anchor="middle" font-family="BC" font-weight="900" font-size="{fs}" fill="#111214">{t}</text></g>'''
def runner(cx,k,n,shirt,stripe,skin):
    return f'''<g transform="translate({cx} 0)">
<path d="M-46 240 L-44 192 Q-42 168 -20 162 L20 162 Q42 168 44 192 L46 240 Z" fill="{skin}" stroke="#052B5C" stroke-width="2.5"/>
<path d="M-29 163 L-16 160 Q0 178 16 160 L29 163 Q27 186 35 200 L35 240 L-35 240 L-35 200 Q-27 186 -29 163 Z" fill="{shirt}" stroke="#052B5C" stroke-width="2.5"/>
<rect x="-34" y="230" width="68" height="10" fill="{stripe}"/>
{bib(-25,190,50,36,n,24)}
<g transform="translate(-52 76) scale(1.62)">{head(k)}</g></g>'''
S={}
S['connexion']='<rect width="600" height="240" fill="#052B5C"/>'+crowd(10,6)+'<rect y="88" width="600" height="14" fill="#084595"/>'+lanes(102,240,3)+checker(500,102,240)+f'<g opacity=".55" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M40 92H128M20 124H112M52 158H120"/></g><g transform="translate(150 22) scale(2.12)">{hare}</g>'
hang='<g transform="translate(%d 0)"><path d="M-29 150 L-16 146 Q0 166 16 146 L29 150 Q27 176 35 192 L35 240 L-35 240 L-35 192 Q-27 176 -29 150 Z" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="7 6"/>%s</g>'
S['bienvenue']='<rect width="600" height="240" fill="#052B5C"/>'+crowd(10,6,5)+'<rect y="88" width="600" height="14" fill="#084595"/>'+lanes(102,240,3)+runner(70,'Guepard','12','#084595','#FFC857','#F2B33D')+runner(185,'Ours','48','#2BB673','#fff','#8A5A3B')+hang%(300,bib(-38,172,76,54,'???',38,True))+runner(415,'Kangourou','7','#E03020','#fff','#D9945E')+runner(530,'Renard','31','#FFC857','#052B5C','#E8672C')
arm=lambda c,sl:f'<path d="M-20 0H150" stroke="#052B5C" stroke-width="58" stroke-linecap="round"/><path d="M-20 0H150" stroke="{c}" stroke-width="52" stroke-linecap="round"/><path d="M-40 0H52" stroke="{sl}" stroke-width="58"/>'
def hand(c): 
    return ''.join(f'<rect x="{146+i*0}" y="{-29+i*15}" width="46" height="14" rx="7" fill="{c}" stroke="#052B5C" stroke-width="2.5"/>' for i in range(4))
S['adresse']='<rect width="600" height="240" fill="#052B5C"/>'+lanes(0,240,3)+f'<g transform="translate(30 172) rotate(-14)">{arm("#F2B33D","#084595")}</g><g transform="translate(570 68) rotate(166)">{arm("#E8672C","#FFC857")}</g><g transform="translate(300 120) rotate(-14)"><rect x="-128" y="-17" width="256" height="34" rx="17" fill="#fff" stroke="#052B5C" stroke-width="3"/><rect x="-46" y="-15.5" width="92" height="31" fill="#E03020"/></g><g transform="translate(30 172) rotate(-14)">{hand("#F2B33D")}</g><g transform="translate(570 68) rotate(166)">{hand("#E8672C")}</g>'
lock=''.join(f'<rect x="{i*100+3}" y="0" width="94" height="240" fill="#084595"/>'+''.join(f'<rect x="{i*100+28}" y="{26+j*11}" width="44" height="4" rx="2" fill="#052B5C"/>' for j in range(3))+f'<rect x="{i*100+80}" y="126" width="7" height="26" rx="3.5" fill="#7E9CC9"/>' for i in range(6))
S['place']=f'''<rect width="600" height="240" fill="#052B5C"/>{lock}<rect x="196" width="208" height="240" fill="#041F45"/><rect x="196" y="22" width="208" height="7" fill="#7E9CC9"/>
<path d="M300 48 V40 a9 9 0 1 0 -9 -9" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M300 48 L240 76 H360 Z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
<path d="M251 72 L272 64 Q300 100 328 64 L349 72 Q346 112 360 132 L360 226 L240 226 L240 132 Q254 112 251 72 Z" fill="#E03020" stroke="#052B5C" stroke-width="3"/><path d="M240 196H360V210H240Z" fill="#fff"/>
<g transform="rotate(-3 300 150)"><rect x="258" y="122" width="84" height="62" rx="5" fill="#fff" stroke="#052B5C" stroke-width="2.5"/><rect x="259" y="173" width="82" height="10" fill="#E03020"/><g transform="translate(270 126) scale(.52)">{hare}</g></g>'''
def icon(x,y,c): return f'<rect x="{x}" y="{y}" width="62" height="62" rx="15" fill="{c}"/>'
import base64
ic='data:image/png;base64,'+base64.b64encode(open(D+'/img/icon.png','rb').read()).decode()
grid=''.join(icon(170+i*66+i*4,122,'#1B4C94') for i in range(4) if i!=1)+''.join(icon(170+i*70,204,'#1B4C94') for i in range(4))
S['ecran']=f'''<rect width="600" height="240" fill="#C24A33"/>{''.join(f'<rect y="{y}" width="600" height="4" fill="#fff"/>' for y in (34,112,190))}
<rect x="146" y="14" width="308" height="300" rx="40" fill="#111214"/><rect x="154" y="22" width="292" height="300" rx="33" fill="#052B5C"/>{grid}
<rect x="166" y="40" width="268" height="62" rx="16" fill="#fff"/><image href="{ic}" x="176" y="50" width="42" height="42" clip-path="inset(0 round 10px)"/>
<text x="228" y="66" font-family="Inter" font-weight="700" font-size="14" fill="#052B5C">Chambre d'appel : 100 m F</text><text x="228" y="86" font-family="Inter" font-size="13" fill="#4A5A78">Verrou dans 45 min</text>
<rect x="234" y="116" width="74" height="74" rx="20" fill="#FFC857"/><image href="{ic}" x="240" y="122" width="62" height="62" clip-path="inset(0 round 15px)"/>'''
b9=base64.b64encode(open(D+'/img/b9.woff2','rb').read()).decode()
if __name__=='__main__':
  os.makedirs('/tmp/f/art',exist_ok=True);jobs=[]
  for k,v in S.items():
    h=f'<meta charset=utf-8><style>@font-face{{font-family:BC;font-weight:900;src:url(data:font/woff2;base64,{b9})}}body{{margin:0}}svg{{display:block}}</style><svg width="600" height="240" viewBox="0 0 600 240" stroke-linejoin="round">{v}</svg>'
    open(f'/tmp/f/art/{k}.html','w').write(h);jobs.append([f'/tmp/f/art/{k}.html',f'{D}/img/{k}.png',600,240,2])
  subprocess.run(['node',D+'/shot.js',json.dumps(jobs)],check=True)
