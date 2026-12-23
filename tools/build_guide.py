"""Optional PDF build using ReportLab and the supplied OFL fonts."""
import re,json
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
root=Path(__file__).resolve().parents[1]/'docs'
s=(root.parent/'src/guide.js').read_text(encoding='utf-8')
chapters=json.loads(s[s.index('['):s.rindex(']')+1])
for font,n in [('Reg','ibm-plex-sans/IBMPlexSans_400Regular'),('Bold','ibm-plex-sans/IBMPlexSans_700Bold'),('Title','manrope/Manrope_700Bold')]:
 fm.registerFont(TTFont(font,str(root.parent/'tools/fonts'/(Path(n).name+'.ttf'))))
fm.registerFontFamily('Reg',normal='Reg',bold='Bold',italic='Reg',boldItalic='Bold')
W,H=A4;left=38;wid=W-2*left
navy='#142340';teal='#006A62';light='#E6F7F2';violet='#5C439F';muted='#50627A'
doc=canvas.Canvas(str(root/'Demo-Guide.pdf'),pagesize=A4,lang='en',invariant=1)
doc.setTitle('Motion Ahead 2.3.0 | Demo Guide');doc.setAuthor('Motion Ahead');doc.setSubject('18 hands-on experiments in motion forecasting')
def rect(x,y,w,h,r,c):
 doc.setFillColor(HexColor(c));doc.roundRect(x,H-y-h,w,h,r,fill=1,stroke=0)
def txt(x,y,text,font='Reg',size=11,color=navy,align='l'):
 doc.setFont(font,size);doc.setFillColor(HexColor(color));{'c':doc.drawCentredString,'l':doc.drawString,'r':doc.drawRightString}[align](x,H-y,text)
def para(s,w,size=11,leading=14.2,color=navy,font='Reg'):
 p=Paragraph(s,ParagraphStyle('p',fontName=font,textColor=HexColor(color),fontSize=size,leading=leading,spaceAfter=0,allowWidows=1,splitLongWords=0))
 return p,p.wrap(w,H)[1]
def draw(p,x,y):
 p,h=p;p.drawOn(doc,x,H-y-h);return y+h
nav=[(1,'Start'),(2,'Motion'),(5,'Camera'),(7,'Objects'),(13,'Games'),(15,'Gestures'),(16,'Results'),(18,'Tests')]
for i,(title,html) in enumerate(chapters,1):
 doc.bookmarkPage('p'+str(i));doc.addOutlineEntry(str(i)+'. '+title,'p'+str(i))
 rect(left,25,11,11,5.5,teal);rect(left+8,29,9,9,4.5,'#8667CA')
 txt(left+25,36,'Motion Ahead', 'Title',12,navy)
 txt(left+124,36,'DEMO GUIDE    /    2.3.0','Bold',9,teal)
 txt(W-left,36,f'{i:02}   /   18','Bold',11,muted,'r')
 rect(left,49,wid,1,0,'#D6E0E9')
 size=min(27,27*wid/fm.stringWidth(title,'Title',27))
 txt(left,85,title,'Title',size)
 speech=re.search(r'<p class="speech">(.*?)</p>',html)[1]
 tip=re.search(r'<p class="rescue">(.*?)</p>',html)[1]
 parts=re.findall(r'<h3>(.*?)</h3><ol>(.*?)</ol><p class="answer">(.*?)</p>',html)
 assert len(parts)==2
 for z in [12.15,11.9,11.7,11.45,11.25,11,10.8,10.6,10.4,10.2]:
  quote=para(speech,wid-32,z+.45,z*1.35,'#FFFFFF','Bold')
  rescue=para(tip,wid-24,z-.55,z*1.23,'#66420B')
  a=[];total=quote[1]+22+rescue[1]+19
  for header,items,ans in parts:
   h=para(header,wid-36,14.4,18,navy,'Title')
   steps=[para(v,wid-31,z,z*1.273) for v in re.findall(r'<li>(.*?)</li>',items)]
   result=para(ans,wid-24,z-.5,z*1.22,'#155B52')
   total+=h[1]+3+sum(max(17,p[1]) for p in steps)+result[1]+17
   a.append((h,steps,result))
  space=(662-total)/11
  if space>=7:break
 assert space>=4.5, (i,space)
 y=103
 rect(left,y,wid,quote[1]+22,10,navy);y=draw(quote,left+16,y+10)+12+space
 for j,(h,steps,result) in enumerate(a):
  rect(left,y+1,21,21,6,violet if j else teal)
  txt(left+10.5,y+16,['A','B'][j],'Bold',11,'#ffffff','c')
  y=draw(h,left+31,y+2)+1+space
  for k,step in enumerate(steps,1):
   txt(left+11,y+11,str(k)+'.','Bold',11,violet if j else teal,'c')
   y=max(y+17,draw(step,left+31,y))+space
  rect(left,y,wid,result[1]+17,7,light)
  y=draw(result,left+12,y+7)+10+space
 rect(left,y,wid,rescue[1]+19,8,'#FFF5DF')
 y=draw(rescue,left+12,y+8)+11
 assert abs(y-765)<.1
 current=max(k for k,l in nav if k<=i)
 for j,(k,l) in enumerate(nav):
  w=(wid+4)/len(nav);x=left+j*w
  rect(x,785,w-4,24,7,navy if k==current else '#EFF3F9')
  txt(x+(w-4)/2,801,l,'Bold',9.4,'#FFFFFF' if k==current else navy,'c')
  doc.linkRect('', 'p'+str(k),(x,H-809,x+w-4,H-785),relative=0,thickness=0)
 print(i,z,round(space,1),end=' • ');doc.showPage()
doc.save()
