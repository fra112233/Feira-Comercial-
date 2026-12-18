import json,re,glob
import os; S=os.path.dirname(os.path.abspath(__file__))+'/'
R=os.path.abspath(S+'../..')+'/'
D=json.load(open(S+'dic.json'))
extra=json.load(open(S+'extra.json')) if __import__('os').path.exists(S+'extra.json') else {}
D.update(extra)
import re as _r
D={_r.sub(r'\s+',' ',k).strip():v for k,v in D.items()}
# i18n.js: pequeno, em todas as páginas (escolha do idioma); i18n-en.js: dicionário + tradutor, só em inglês
open(R+'i18n.js','w',encoding='utf-8',newline='\n').write(open(S+'motor.js').read())
m=open(S+'motor-en.js').read().replace('__DICIONARIO__', json.dumps(D,ensure_ascii=False,indent=0,sort_keys=True))
open(R+'i18n-en.js','w',encoding='utf-8',newline='\n').write(m)
print('dic',len(D))

# ── francês e espanhol: o mesmo tradutor (motor-en.js) com as regras e o dicionário de cada idioma.
# Um texto que ainda não tenha tradução aparece em inglês (é melhor do que em português para quem escolheu fr/es).
LINGUAS = {'fr': ('fr-FR', 'francês'), 'es': ('es-ES', 'espanhol')}
motor = open(S+'motor-en.js').read()
ini = motor.index('  // palavras soltas'); fim = motor.index('  ];', ini) + len('  ];')
for l, (loc, nome) in LINGUAS.items():
    dl = json.load(open(S+'dic-'+l+'.json')) if os.path.exists(S+'dic-'+l+'.json') else {}
    dl = {_r.sub(r'\s+',' ',k).strip(): v for k, v in dl.items()}
    Dl = dict(D); Dl.update(dl)
    m = motor[:ini] + open(S+'regras-'+l+'.js').read().rstrip('\n') + motor[fim:]
    m = (m.replace('i18n-en.js', 'i18n-'+l+'.js').replace('modo inglês', 'modo '+nome).replace('o inglês.', 'o '+nome+'.')
          .replace('api._en', 'api._'+l).replace("'en-GB'", "'"+loc+"'").replace('[data-en]', '[data-'+l+']')
          .replace("getAttribute('data-en')", "getAttribute('data-"+l+"')").replace("removeAttribute('data-en')", "removeAttribute('data-"+l+"')")
          .replace('motor-en.js + dic.json + extra.json', 'motor-en.js + regras-'+l+'.js + dic-'+l+'.json'))
    m = m.replace('__DICIONARIO__', json.dumps(Dl, ensure_ascii=False, indent=0, sort_keys=True))
    open(R+'i18n-'+l+'.js', 'w', encoding='utf-8', newline='\n').write(m)
    print(l, len(dl), 'traduzidos de', len(D))
