"""Maquette « Stories du back-office » (#2618). Données inventées. python3 gen.py"""
import json, re, pathlib, datetime
HERE = pathlib.Path(__file__).parent; OUT = HERE / "project"
ANIMAL = (HERE.parent / "communaute-reactions/Animal.dc.html").read_text()
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&amp;family=Inter:wght@400;500;600;700&amp;display=swap">'
BC = "font-family: 'Barlow Condensed', system-ui, sans-serif"
MED = ["#E9B949", "#C9CDD3", "#B9774A"]
KIT = {"FRA": ("#0055A4", "#FFFFFF", "#EF4135"), "GBR": ("#012169", "#FFFFFF", "#C8102E"), "ITA": ("#0064AA", "#FFFFFF", "#0064AA"),
       "NED": ("#F36C21", "#FFFFFF", "#21468B"), "BEL": ("#111214", "#FDDA24", "#EF3340"), "SUI": ("#DA291C", "#FFFFFF", "#DA291C"), "ESP": ("#AA151B", "#F1BF00", "#AA151B")}
OUTLINE = "M17 3 C20 11 40 11 43 3 L51 7 C47 17 47 24 52 31 L52 61 Q30 64 8 61 L8 31 C13 24 13 17 9 7 Z"
uid = 0

def singlet(cc, w, style=""):
    global uid; uid += 1; b, s, e = KIT[cc]
    return f'''<svg aria-hidden="true" width="{w}" height="{round(w*64/60)}" viewBox="0 0 60 64" style="display: block; flex: none; {style}"><defs><clipPath id="s{uid}"><path d="{OUTLINE}"></path></clipPath></defs><g clip-path="url(#s{uid})"><rect width="60" height="64" fill="{b}"></rect><rect y="16" width="60" height="9" fill="{s}"></rect><rect y="25" width="60" height="5" fill="{e}"></rect><rect x="17" y="34" width="26" height="18" rx="2" fill="#FFFFFF"></rect></g><path d="{OUTLINE}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.2"></path></svg>'''

def animal(kind, size):
    g = re.search(r'\{\{ is%s \}\}.*?(<g>.*?</g>)' % kind, ANIMAL, re.S).group(1)
    if kind == "Impala": g = g.replace('stroke="#052B5C" stroke-width="3"', 'stroke="#F3E3C7" stroke-width="3"')
    return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="4 0 56 62" style="display: block; flex: none">{g}</svg>'

def dot(i, s=18): return f'<span style="flex: none; width: {s}px; height: {s}px; border-radius: 50%; background: {MED[i]}; color: #111214; {BC}; font-weight: 800; font-size: {s-4}px; line-height: {s}px; text-align: center">{i+1}</span>'

def page(name, title, body, w=360, h=640, script="class Component extends DCLogic {\n  renderVals() { return {}; }\n}", props=None, css=""):
    p = dict(props or {}); p["$preview"] = {"width": w, "height": h}
    (OUT / f"{name}.dc.html").write_text(f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT}
<style>
body{{margin:0}}
{css}</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{json.dumps(p, ensure_ascii=False).replace("&","&amp;").replace("'","&#39;")}'>
{script}
</script>
</body>
</html>
''')

def story(name, title, inner):
    page(name, title, f'<div style="position: relative; width: 360px; height: 640px; box-sizing: border-box; overflow: hidden; background: #052B5C; color: #F8F8F8; font-family: Inter, system-ui, sans-serif; font-size: 14px; line-height: 20px">{inner}</div>')

def head(when, title, size=52, extra=""):
    return f'''<p style="position: absolute; left: 24px; right: 24px; bottom: 546px; margin: 0; font-size: 13px; line-height: 18px; color: #B7C6E0">{when}</p><div style="position: absolute; left: 24px; right: 24px; top: 100px"><h1 style="margin: 0; {BC}; font-weight: 900; font-size: {size}px; line-height: .92; text-transform: uppercase">{title}</h1>{extra}</div>'''
FOOT = f'<div style="position: absolute; left: 24px; right: 24px; bottom: 60px; display: flex; align-items: center; justify-content: space-between; gap: 12px"><span style="{BC}; font-weight: 800; font-size: 16px; line-height: 24px; padding: 0 8px; background: #E03020; color: #FFFFFF">FRENCH TRACK PRONO</span><span style="font-size: 13px; font-weight: 600">frenchtrackprono.com</span></div>'

# 1. Le podium des joueurs : chacun avance dans son couloir selon la part de joueurs qui le choisit.
def lanes(name, when, event, rows, her):
    H, W, X0 = 57, 34, 16
    out = ""
    for i, (n, cc, pct) in enumerate(rows):
        x = round(X0 + pct / 100 * (318 - W - X0))
        lead = i < 3
        val = f'<span style="position: absolute; top: 24px; {"right: %dpx" % (360 - x + 8) if pct >= 30 else "left: %dpx" % (x + W + 8)}; {BC}; font-weight: 900; font-size: 28px; line-height: 28px; color: #FFFFFF">{pct} %</span>'
        out += f'''<div style="position: relative; height: {H}px; box-sizing: border-box; border-top: 2px solid #F8F8F8"><div style="position: absolute; left: {X0}px; top: 3px; right: 48px; display: flex; align-items: center; gap: 6px; font-size: 13px; line-height: 18px; font-weight: 600; white-space: nowrap; overflow: hidden">{dot(i, 16) if lead else ""}<span style="overflow: hidden; text-overflow: ellipsis">{n}</span></div>{singlet(cc, 32, f"position: absolute; left: {x}px; top: 20px")}{val}</div>'''
    chk = "background-color: #F8F8F8; background-image: conic-gradient(#111214 25%, transparent 0 50%, #111214 0 75%, transparent 0); background-size: 14px 14px"
    story(name, "Story, le podium des joueurs", head(when, "Le podium<br>des joueurs", 56, f'<p style="margin: 8px 0 0; {BC}; font-weight: 700; font-size: 24px; line-height: 26px; color: #FFC857">{event}<span style="margin-left: 8px; font-family: Inter, system-ui, sans-serif; font-weight: 400; font-size: 13px; color: #D6E0F0">avant la finale</span></p>') +
      f'<div style="position: absolute; left: 0; right: 0; top: 246px; background: #C24A33; border-bottom: 2px solid #F8F8F8">{out}<div aria-hidden="true" style="position: absolute; top: 0; bottom: 0; left: 320px; width: 14px; {chk}"></div></div>' +
      f'<p style="position: absolute; left: 24px; right: 24px; top: 538px; margin: 0; font-size: 12px; line-height: 16px; letter-spacing: 0; color: #D6E0F0">Part des joueurs qui {her} mettent sur leur podium</p>' + FOOT.replace("bottom: 60px", "bottom: 44px"))

# 2. Le vrai podium face aux pronos.
def podium(name, when, title, size, steps, seen, perfect):
    order = [(1, 100, 100), (0, 136, 112), (2, 80, 100)]
    cols = ""
    for i, h, w in order:
        n, cc, pct, ordn = steps[i]
        cols += f'''<div style="width: {w}px; display: flex; flex-direction: column; align-items: center"><p style="margin: 0 0 4px; padding: 0 2px; {BC}; font-weight: 700; font-size: 18px; line-height: 18px; text-align: center; overflow-wrap: anywhere">{n}</p>{singlet(cc, 60 if i == 0 else 52)}<div style="width: 100%; height: {h}px; box-sizing: border-box; margin-top: -2px; padding-top: 8px; background: {MED[i]}; color: #111214; text-align: center"><p style="margin: 0; {BC}; font-weight: 900; font-size: {40 if i == 0 else 32}px; line-height: 1">{pct} %</p><p style="margin: 0; font-size: 12px; line-height: 15px; font-weight: 500">{ordn}</p></div></div>'''
    seenrow = "".join(f'<span style="display: flex; align-items: center; gap: 6px; min-width: 0">{dot(i,16)}<span style="min-width: 0">{n}</span></span>' for i, n in enumerate(seen))
    story(name, "Story, le vrai podium", head(when, title, size) +
      f'<div style="position: absolute; left: 24px; right: 24px; top: 188px; height: 264px; display: flex; align-items: flex-end; justify-content: center">{cols}</div>'
      f'<div aria-hidden="true" style="position: absolute; left: 0; right: 0; top: 452px; height: 22px; background: #C24A33; border-top: 2px solid #F8F8F8; border-bottom: 2px solid #F8F8F8"><div style="margin-top: 10px; height: 2px; background: #F8F8F8"></div></div>'
      f'<div style="position: absolute; left: 24px; right: 24px; top: 482px"><p style="margin: 0; font-size: 13px; line-height: 18px; color: #D6E0F0">Les joueurs voyaient ce podium</p><div style="margin-top: 4px; display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 13px; line-height: 18px; font-weight: 600">{seenrow}</div></div><p style="position: absolute; left: 24px; right: 24px; top: 544px; margin: 0; font-size: 13px; line-height: 18px; color: #D6E0F0">{perfect}</p>' + FOOT.replace("bottom: 60px", "bottom: 44px"))

# 3. Battez FrenchTrack : cent spectateurs, un par centième des joueurs.
def crowd(name, when, pct, verb, event, picks, pts):
    seats = ""
    for r in range(5):
        for k in range(20):
            idx = r * 20 + k; on = idx < pct
            cx = 12 + k * 15.6 + (7.8 if r % 2 else 0); cy = 14 + r * 26
            f = "#FFC857" if on else "#2A5796"
            seats += f'<circle cx="{cx:.1f}" cy="{cy}" r="4.4" fill="{f}"></circle><path d="M{cx-6.6:.1f} {cy+15} v-4 a6.6 5.6 0 0 1 13.2 0 v4 z" fill="{f}"></path>'
    rows = "".join(f'<li style="display: flex; align-items: center; gap: 8px; min-width: 0">{dot(i,16)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{n}</span></li>' for i, n in enumerate(picks))
    story(name, "Story, Battez FrenchTrack", f'''<p style="position: absolute; left: 24px; right: 24px; bottom: 546px; margin: 0; font-size: 13px; line-height: 18px; color: #B7C6E0">{when}</p><div style="position: absolute; left: 24px; right: 24px; top: 98px"><h1 style="margin: 0; {BC}; font-weight: 900; text-transform: uppercase"><span style="display: block; font-size: 144px; line-height: .92; color: #FFC857">{pct} %</span><span style="display: block; font-size: 34px; line-height: .98">{verb}</span></h1></div>
<svg role="img" aria-label="{pct} spectateurs allumés sur 100" width="324" height="136" viewBox="0 0 324 136" style="position: absolute; left: 18px; top: 302px">{seats}</svg>
<div style="position: absolute; left: 24px; right: 24px; top: 442px; box-sizing: border-box; padding: 10px 14px; border-radius: 6px; background: #F8F8F8; color: #111214; display: flex; align-items: center; gap: 12px; transform: rotate(-1.5deg)"><div style="flex: 1; min-width: 0"><p style="margin: 0 0 4px; font-size: 12px; line-height: 16px; color: #4A5A78">Son podium au {event}</p><ul style="list-style: none; margin: 0; padding: 0; font-size: 13px; line-height: 19px; font-weight: 600">{rows}</ul></div><p style="margin: 0; flex: none; {BC}; font-weight: 900; font-size: 44px; line-height: 44px">{pts}<span style="font-size: 20px"> pts</span></p></div>''' + FOOT.replace("bottom: 60px", "bottom: 44px"))

# 4. La soirée en chiffres : le tableau d'affichage, et les animaux des familles qui ont couru.
def board(name, when, rows, best, kinds):
    li = "".join(f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px"><span style="font-size: 24px; font-weight: 700">{l}</span><span style="font-size: 56px; line-height: 56px; font-weight: 900">{v}</span></div>' for l, v in rows)
    an = "".join(animal(k, 52) for k in kinds)
    story(name, "Story, la soirée en chiffres", head(when, "La soirée<br>en chiffres", 56) +
      f'''<div aria-hidden="true" style="position: absolute; left: 76px; right: 76px; top: 470px; height: 56px; border-left: 8px solid #041F45; border-right: 8px solid #041F45"></div>
<div style="position: absolute; left: 16px; right: 16px; top: 210px; padding: 8px; background: #041F45; border-radius: 4px"><div style="padding: 10px 14px 12px; background-color: #111214; background-image: radial-gradient(circle, rgba(255,200,87,.12) 1px, transparent 1.4px); background-size: 5px 5px; color: #FFC857; {BC}">{li}<p style="margin: 6px 0 0; font-size: 18px; line-height: 20px; font-weight: 700; color: #D9AE57">{best}</p></div></div>
<div aria-hidden="true" style="position: absolute; left: 0; right: 0; top: 520px; height: 26px; background: #C24A33; border-top: 2px solid #F8F8F8; border-bottom: 2px solid #F8F8F8"></div>
<div aria-hidden="true" style="position: absolute; left: 24px; right: 24px; top: 484px; display: flex; justify-content: space-between">{an}</div>''' + FOOT.replace("bottom: 60px", "bottom: 48px"))

W1, W2 = "Meeting de Rivemont, vendredi 8 janvier", "Championnats du monde en salle de Valcourt, samedi 20 mars"
lanes("Pronos", W1, "60 m femmes", [("Inès Valadier", "FRA", 84), ("Maud Kerbrat", "BEL", 67), ("Romane Rivière", "FRA", 52), ("Lena Marchetti", "ITA", 31), ("Anouk Dubreuil", "SUI", 18)], "la")
lanes("PronosLong", W2, "Heptathlon hommes", [("Maximilien Castagné-Ollivier de Montclair", "FRA", 100), ("Yanis Lacombe", "NED", 97), ("Timéo Bellanger", "GBR", 62), ("Sacha Fourcade", "ESP", 1), ("Malo Le Goff", "FRA", 0)], "le")
lanes("PronosSoir", "Meeting de Valcourt, samedi 9 janvier", "Perche hommes", [("Sacha Bellanger", "FRA", 91), ("Tom Marchetti", "ITA", 58), ("Yanis Lacombe", "BEL", 47), ("Noé Kerbrat", "FRA", 40), ("Timéo Dubreuil", "SUI", 22)], "le")
podium("Resultat", W1, "Surprise<br>au 1500 m", 56, [("Noé Fourcade", "FRA", 9, "l'avaient 1er"), ("Ilyes Lacombe", "BEL", 34, "l'avaient 2e"), ("Tom Marchetti", "ITA", 21, "l'avaient 3e")], ["Lacombe", "Marchetti", "Le Goff"], "2 % ont trouvé le podium parfait")
podium("ResultatLong", W2, "Le podium du 3000 m steeple", 48, [("C. Castagné-Ollivier", "FRA", 71, "l'avaient 1re"), ("Maëlle Vandenbergh", "NED", 48, "l'avaient 2e"), ("R. Bellanger-Rivière", "FRA", 100, "l'avaient 3e")], ["Castagné-Ollivier", "Vandenbergh", "Bellanger-Rivière"], "38 % ont trouvé le podium parfait")
crowd("Defi", W1, 38, "des joueurs ont battu FrenchTrack", "60 m femmes", ["Inès Valadier", "Romane Rivière", "Lena Marchetti"], 14)
crowd("DefiLong", W2, 1, "des joueurs a battu FrenchTrack", "3000 m steeple", ["Camille Castagné-Ollivier", "Maëlle Vandenbergh", "Romane Bellanger-Rivière"], 28)
board("Bilan", W1, [("joueurs", "214"), ("pronos", "1 486"), ("finales", "9"), ("podiums parfaits", "31")], "Mieux devinée : 60 m femmes", ["Guepard", "Impala", "Lievre", "Chat", "Ours"])
board("BilanLong", W2, [("joueurs", "12 480"), ("pronos", "104 312"), ("finales", "14"), ("podiums parfaits", "0")], "Mieux devinée : 3000 m steeple hommes", ["Guepard", "Impala", "Lievre", "Kangourou", "Chat", "Ours", "Renard"][:6])

# Écrans du back-office
CSS = """.num{font-family:'Barlow Condensed',system-ui,sans-serif;font-variant-numeric:tabular-nums}
.ttl{font-family:'Barlow Condensed',system-ui,sans-serif;font-weight:900;text-transform:uppercase;line-height:.95;margin:0}
a,button,select{font:inherit;color:inherit;text-decoration:none}
button,select{cursor:pointer}
button:focus-visible,a:focus-visible,select:focus-visible{outline:3px solid #FFC857;outline-offset:2px}
"""
def ic(d, s=20): return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none">{d}</svg>'
SHARE = '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"></path>'; DOWN = '<path d="M12 4v11M8 11l4 4 4-4M5 19h14"></path>'; LOCK = '<rect x="5" y="11" width="14" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path>'
def thumb(expr_scale, sizes): 
    w, h = sizes
    return "".join(f'<sc-if value="{{{{{v}.is{n}}}}}" hint-placeholder-val="{{{{ false }}}}"><dc-import name="{n}" hint-size="360px,640px"></dc-import></sc-if>' for v in [expr_scale] for n in ["Pronos","PronosLong","PronosSoir","Resultat","ResultatLong","Defi","DefiLong","Bilan","BilanLong"])
main = f'''<div style="width: 100%; min-height: {{{{minH}}}}; box-sizing: border-box; background: {{{{c.page}}}}; color: {{{{c.text}}}}; font-family: Inter, system-ui, sans-serif; font-size: 15px; line-height: 1.4">
  <div style="display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 16px; background: #041F45; color: #B7C6E0; font-size: 13px"><span>back-office</span><a href="#" style="min-height: 44px; display: flex; align-items: center; color: #F8F8F8; font-weight: 600">Retour à l'app</a></div>
  <main style="box-sizing: border-box; max-width: 720px; padding: 8px 16px 32px">
    <button type="button" onClick="{{{{goBack}}}}" style="min-height: 44px; padding: 0; display: flex; align-items: center; gap: 4px; border: 0; background: transparent; font-weight: 600; color: {{{{c.sub}}}}">{ic('<path d="M15 6l-6 6 6 6"></path>', 18)}{{{{backTo}}}}</button>
    <h1 class="ttl" style="font-size: 40px; margin-top: 4px">{{{{title}}}}</h1>

    <sc-if value="{{{{list}}}}" hint-placeholder-val="{{{{ true }}}}">
      <label style="display: block; margin-top: 16px"><span style="display: block; font-size: 13px; color: {{{{c.sub}}}}">Soirée</span>
        <select value="{{{{evening}}}}" onChange="{{{{pickEvening}}}}" style="margin-top: 4px; width: 100%; min-height: 48px; padding: 0 12px; border: 1px solid {{{{c.line}}}}; border-radius: 12px; background: {{{{c.card}}}}; font-weight: 600"><option value="done">Meeting de Rivemont, 8 janvier</option><option value="live">Meeting de Valcourt, ce soir</option><option value="next">Meeting de Montclair, 16 janvier</option></select></label>
      <sc-if value="{{{{some}}}}" hint-placeholder-val="{{{{ true }}}}"><button type="button" style="margin-top: 16px; width: 100%; min-height: 52px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 12px; background: #E03020; color: #FFFFFF; font-weight: 700; box-shadow: 0 3px 0 #9E1F14">{ic(SHARE)}{{{{shareAll}}}}</button>
      <p style="margin: 12px 0 0; font-size: 13px; color: {{{{c.sub}}}}">Touche un visuel pour changer de finale ou le partager seul.</p></sc-if>
      <sc-if value="{{{{none}}}}" hint-placeholder-val="{{{{ false }}}}"><p style="margin: 16px 0 0; padding: 12px 16px; border-radius: 12px; background: {{{{c.card}}}}">Rien à publier avant le verrou des pronos, pour ne pas influencer les joueurs.</p></sc-if>
      <ul style="list-style: none; margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 12px">
        <sc-for list="{{{{items}}}}" as="i" hint-placeholder-count="4"><li style="min-width: 0">
          <sc-if value="{{{{i.ready}}}}" hint-placeholder-val="{{{{ true }}}}"><button type="button" aria-label="{{{{i.open}}}}" onClick="{{{{i.go}}}}" style="display: block; width: 100%; aspect-ratio: 9 / 16; padding: 0; border: 1px solid {{{{c.line}}}}; border-radius: 12px; overflow: hidden; background: #052B5C; text-align: left"><span style="display: block; width: 360px; height: 640px; transform: scale({{{{scale}}}}); transform-origin: 0 0">{thumb("i",(0,0))}</span></button></sc-if>
          <sc-if value="{{{{i.wait}}}}" hint-placeholder-val="{{{{ false }}}}"><div style="box-sizing: border-box; width: 100%; aspect-ratio: 9 / 16; padding: 16px; border: 1px dashed {{{{c.line}}}}; border-radius: 12px; display: flex; flex-direction: column; justify-content: center; gap: 8px; color: {{{{c.sub}}}}">{ic(LOCK, 24)}<p style="margin: 0; font-weight: 600; color: {{{{c.text}}}}">{{{{i.why}}}}</p><p style="margin: 0; font-size: 13px">{{{{i.detail}}}}</p></div></sc-if>
          <p style="margin: 8px 0 0; font-weight: 600; line-height: 20px">{{{{i.name}}}}</p><p style="margin: 0; font-size: 13px; line-height: 18px; color: {{{{c.sub}}}}">{{{{i.event}}}}</p>
        </li></sc-for>
      </ul>
    </sc-if>

    <sc-if value="{{{{one}}}}" hint-placeholder-val="{{{{ false }}}}">
      <sc-if value="{{{{choice}}}}" hint-placeholder-val="{{{{ true }}}}"><label style="display: block; margin-top: 16px"><span style="display: block; font-size: 13px; color: {{{{c.sub}}}}">{{{{hint}}}}</span>
        <select value="{{{{alt}}}}" onChange="{{{{pickAlt}}}}" style="margin-top: 4px; width: 100%; min-height: 48px; padding: 0 12px; border: 1px solid {{{{c.line}}}}; border-radius: 12px; background: {{{{c.card}}}}; font-weight: 600"><option value="0">{{{{opt0}}}}</option><option value="1">{{{{opt1}}}}</option></select></label></sc-if>
      <div style="margin: 16px auto 0; width: 270px; height: 480px; border-radius: 12px; overflow: hidden; border: 1px solid {{{{c.line}}}}"><div style="width: 360px; height: 640px; transform: scale(.75); transform-origin: 0 0">{thumb("cur",(0,0))}</div></div>
      <button type="button" style="margin-top: 20px; width: 100%; min-height: 52px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 12px; background: #E03020; color: #FFFFFF; font-weight: 700; box-shadow: 0 3px 0 #9E1F14">{ic(SHARE)}Partager</button>
      <button type="button" style="margin-top: 12px; width: 100%; min-height: 48px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid {{{{c.line}}}}; border-radius: 12px; background: transparent; font-weight: 600">{ic(DOWN)}Télécharger</button>
    </sc-if>
  </main>
</div>'''
script = '''class Component extends DCLogic {
  constructor(p) { super(p); this.state = { ev: p.evening || 'done', one: p.one ?? null, alt: '0' }; }
  renderVals() {
    var self = this, s = this.state, dark = this.props.dark ?? true, W = Number(this.props.w || 390);
    var c = dark ? { page: '#052B5C', card: '#0A3A7A', text: '#F8F8F8', sub: '#B7C6E0', line: 'rgba(255,255,255,.28)' }
      : { page: '#F3F5F9', card: '#FFFFFF', text: '#052B5C', sub: '#4A5D7E', line: 'rgba(5,43,92,.28)' };
    var V = [
      { k: 'Pronos', name: 'Le podium des joueurs', event: '60 m femmes', hint: 'Finale proposée : la plus pronostiquée', o: ['60 m femmes', 'Heptathlon hommes'] },
      { k: 'Resultat', name: 'Le vrai podium', event: '1500 m hommes', hint: 'Finale proposée : la plus grosse surprise', o: ['1500 m hommes', '3000 m steeple femmes'] },
      { k: 'Defi', name: 'Battez FrenchTrack', event: '60 m femmes', hint: 'Défi de la soirée', o: ['60 m femmes', '3000 m steeple femmes'] },
      { k: 'Bilan', name: 'La soirée en chiffres', event: '9 finales' }];
    var L = [null, ['Après la finale', 'Le résultat du 1500 m est attendu vers 21\u00a0h\u00a010.'], ['Pas assez de pronos', '12 joueurs sur cette finale, il en faut 30.'], ['Après la soirée', 'Il reste 6 finales à courir.']];
    var flag = function (o, k) { o['is' + k] = true; return o; };
    var live = s.ev === 'live', next = s.ev === 'next';
    var items = V.map(function (v, i) { var wait = next ? ['Après le verrou', 'Les pronos ferment le 16 janvier à 20\u00a0h.'] : live && L[i]; return flag({ name: v.name, event: next ? 'finale à venir' : live ? ['Perche hommes', '1500 m femmes', '800 m femmes', '7 finales au programme'][i] : v.event, ready: !wait, wait: !!wait, why: wait ? wait[0] : '', detail: wait ? wait[1] : '', open: 'Ouvrir : ' + v.name, go: function () { self.setState({ one: i, alt: '0' }); } }, v.k + (live && i === 0 ? 'Soir' : '')); });
    var n = items.filter(function (i) { return i.ready; }).length, o = s.one === null ? null : V[s.one];
    return { c: c, minH: (this.props.h || 1130) + 'px', scale: ((W - 32 - 12) / 2) / 360, list: !o, one: !!o, items: items, none: n === 0, some: n > 0, shareAll: n > 1 ? 'Partager les ' + n + ' visuels' : 'Partager le visuel prêt',
      evening: s.ev, pickEvening: function (e) { self.setState({ ev: e.target.value }); }, title: o ? o.name : 'Stories', backTo: o ? 'Stories' : 'Soirées', goBack: function () { self.setState({ one: null }); },
      choice: !!(o && o.o && s.ev === 'done'), hint: o ? o.hint : '', opt0: o && o.o ? o.o[0] : '', opt1: o && o.o ? o.o[1] : '', alt: s.alt, pickAlt: function (e) { self.setState({ alt: e.target.value }); }, cur: o ? flag({}, o.k + (s.ev === 'live' ? 'Soir' : s.alt === '1' ? 'Long' : '')) : {} };
  }
}'''
P = {"dark": {"editor": "boolean", "default": True}, **{k: {"editor": None} for k in ["evening", "one", "w", "h"]}}
page("Main", "Back-office, Stories", main, 390, 1130, script, P, CSS)
def screen(name, title, attrs, w, h): page(name, title, f'<div style="width: 100%"><dc-import name="Main" {attrs} h="{h}" hint-size="100%,{h}px"></dc-import></div>', w, h)
B, order = {}, []
def put(f, x, y, w, h, t, i=False):
    B[f + ".dc.html"] = {"x": x, "y": y, "w": w, "h": h, "title": t, **({"is_interactive": True} if i else {})}; order.append(f + ".dc.html")
scr = [("Main", "", "Les visuels de la soirée", 390, 1130), ("Detail", 'one="{{ 1 }}"', "Un visuel ouvert", 390, 910), ("Attente", 'evening="live"', "Pendant la soirée, un seul prêt", 390, 1130), ("Verrou", 'evening="next"', "Avant le verrou, rien à publier", 390, 1130)]
for k, (f, a, t, w, h) in enumerate(scr):
    if f != "Main": screen(f, t, a, w, h)
    screen(f + "Clair", t, a + ' dark="{{ false }}"', w, h)
    put(f, k * 470, 1950, w, h, t + " (sombre)", True); put(f + "Clair", k * 470, 3210, w, h, t + " (clair)", True)
screen("Etroit", "Stories à 320 px", 'w="320"', 320, 1050); put("Etroit", 1880, 1950, 320, 1050, "Écran étroit, 320 px", True)
T = ["1. Après le verrou, avant la finale", "2. Après la finale", "3. Battez FrenchTrack", "4. Fin de soirée"]
for k, f in enumerate(["Pronos", "Resultat", "Defi", "Bilan"]):
    put(f, k * 440, 0, 360, 640, T[k]); put(f + "Long", k * 440, 960, 360, 640, T[k][:2] + " Noms longs, cas extrêmes")
order.remove("Main.dc.html"); order.insert(0, "Main.dc.html")
put("PronosSoir", 1760, 0, 360, 640, "1. Autre soirée, concours")
N = lambda y, t: {"x": 0, "y": y, "text": t, "kind": "title1", "maxW": 1680}
(OUT / "canvas.json").write_text(json.dumps({"v": 3, "createdOnFiles": {"v": 1, "at": "2026-12-26T09:00:00Z"}, "title": "Stories du back-office au style Jeu", "launch": {"view": "canvas"}, "pages": [], "boards": B, "order": order,
  "notes": {"t1": N(-240, "Les quatre visuels à publier"), "t2": N(720, "Les mêmes, avec des données extrêmes"), "t3": N(1710, "La page Stories du back-office")}, "designSystems": []}, ensure_ascii=False, indent=1))
print(len(B), "planches")
