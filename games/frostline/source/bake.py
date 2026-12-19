import numpy as np, json, random, base64,struct
from math import *
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation
from pathlib import Path
sides=(-1,1)
random.seed(71)
parts={}
coarse=False
vec=np.array
def rig(n):
 global V,T,org,rot
 V=[];T=[];parts[n+('_far' if coarse else '')]=(V,T)
 org=vec([0.,0.,0.]);rot=np.eye(3)
def at(x=0,y=0,z=0,roll=0,yaw=0,tilt=0):
 global org,rot
 org=vec([x,y,z]);rot=Rotation.from_euler('YXZ',[yaw,tilt,roll]).as_matrix()
def norm(a):
 return a / np.maximum(1.e-10,np.linalg.norm(a,axis=-1,keepdims=True))
def grid(p,c,tex='plating',uv=(1,1),n=None,closed=True,flip=1,ao=1):
 # Sampled rings; normals are derivatives of the deformed surface.
 p=np.array(p,float)
 h,w=p.shape[:2]; start=len(V)
 if n is None:
  dx=np.gradient(p,axis=1)
  if closed:dx[:,0]=dx[:,-1]=p[:,1]-p[:,-2]
  dy=np.gradient(p,axis=0)
  n=norm(np.cross(dx,dy))*flip
 if coarse:
  # Coarsen the parametric sampling rather than deleting every nth triangle.
  # Keep both ends of the UV seam, tips, joint endpoints and full-res normals.
  def idx(n,least):
   return np.rint(np.linspace(0,n-1,min(n,max(least,int(n*.41))))).astype(int)
  mask=np.ix_(idx(h,4),idx(w,5))
  p=p[mask];n=n[mask]
  h,w=p.shape[:2]
 arr=np.empty((h,w,13));arr[:,:,:3]=p@rot.T+org;arr[:,:,3:6]=n@rot.T
 arr[:,:,6]=np.linspace(0,uv[0],w)
 arr[:,:,7]=np.linspace(uv[1],0,h)[:,None]
 arr[:,:,8:11]=vec([c>>16,(c>>8)&255,c&255]);arr[:,:,11]=texs.index(tex);arr[:,:,12]=ao
 V.extend(arr.reshape(-1,13).tolist())
 idx=np.arange(h*w).reshape(h,w)[:-1,:-1].flatten()+start
 T.extend(np.stack([idx,idx+1,idx+w,idx+1,idx+w+1,idx+w],axis=-1).reshape(-1,3).tolist())
def sp(x,a):return np.sign(x)*np.abs(x)**a
def surface(rows,c,t='plating',N=26,k=1,uv=(1,1),detail=None,ao=1):
 # y radiusX radiusZ centerX centerZ
 u=np.linspace(-pi,pi,N+1)[None,:]
 rows=np.array([list(r)+[0]*(5-len(r)) for r in rows])
 y,rx,rz,x,z=rows.T[:,:,None]
 r=1 if detail is None else detail(y,u)
 P=np.stack((x+rx*r*sp(np.sin(u),k),y+u*0,z+rz*r*sp(np.cos(u),k)),axis=2)
 grid(P,c,t,uv,ao=ao)
def bulb(x,y,z,w,h,l,c,t='plating',N=20,H=12,k=1,detail=None,ao=1):
 a=np.linspace(-1.562,1.562,H+1)
 surface([(y+h*sp(sin(v),k),w*cos(v)**k,l*cos(v)**k,x,z) for v in a],c,t,N,k,(1.8,1),detail,ao)
def cable(path,r,c,t='plating',N=10,L=0,bend=0,uv=(1,1),ref=(0,0,1),ao=1,profile=1):
 a=vec([list(p[:3])+[p[3] if len(p)>3 else 1] for p in path])
 p=CubicSpline(np.arange(len(a)),a,bc_type='natural')(np.linspace(0,len(a)-1,L)) if L else a
 z=norm(np.gradient(p[:,:3],axis=0))
 if abs(z[0]@ref)>.95:ref=(0,1,0)
 # Parallel transport the section frame along the spline.
 x=np.empty_like(z);x[0]=np.cross(z[0],ref);x[0]/=np.linalg.norm(x[0])
 for j in range(1,len(x)):
  v=x[j-1]-(x[j-1]@z[j])*z[j]
  x[j]=v/max(1e-6,np.linalg.norm(v))
 y=np.cross(z,x)
 u=np.linspace(0,2*pi,N+1)[None,:,None]
 v=np.linspace(0,1,len(p))[:,None,None]
 P=p[:,None,:3]+r*np.maximum(.001,p[:,None,3:])*(1+bend*np.sin(5*u+v*5))*(sp(np.cos(u),profile)*x[:,None,:]+sp(np.sin(u),profile)*y[:,None,:])
 grid(P,c,t,uv,ao=ao)
def rim(x,y,z,w,h,d,b,c,t='plating',N=4,ao=1):
 def loop(g,z0):
  pts=[]
  for i in range(4):
   for a in np.linspace(i*pi/2,(i+1)*pi/2,N):
    pts.append([x+(1 if i in (0,3) else -1)*(w/2-b)+(b-g)*cos(a),y+(1 if i<2 else -1)*(h/2-b)+(b-g)*sin(a),z+z0])
  return pts+[pts[0]]
 f=min(d*.3,b*.44,.006)
 grid([loop(g,d0) for g,d0 in [(f,-d/2),(.19*f,-d/2+.27*f),(0,-d/2+f),(0,d/2-f),(.19*f,d/2-.27*f),(f,d/2)]],c,t,(1.8,.39),ao=ao)
 for i in sides:
  q=loop(f,i*d/2);m=len(V);nn=len(q)
  for p in q:
   V.append([*(rot@p+org),*rot[:,2]*i,.5+(p[0]-x)/w,.5-(p[1]-y)/h,c>>16,(c>>8)&255,c&255,texs.index(t),ao])
  for j in range(1,nn-2):T.append([m,m+j,m+j+1])
def rivet(x,y,z,r=.006,c=0xb0aca4):
 rim(x,y,z,r*2,r*2,r*.71,r*.97,c,N=2)
 rim(x,y,z-r*.4,r,r*.84,r*.21,r*.4,0x161a18,N=2)
def band(x,y,z,r,h,c,t='plating',N=24,l=1,k=1):
 surface([(y+h*j,r*f,r*f*l,x,z) for j,f in [(-.5,.86),(-.44,.97),(-.33,1),(.33,1),(.44,.97),(.5,.86)]],c,t,N,k)
def tag(x,y,z,w,h,t,c=0xffffff):
 grid([[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z]],[[x-w/2,y+h/2,z],[x+w/2,y+h/2,z]]],c,t,flip=-1,closed=False)
texs=['plating','scuffed','ribbed','suede','bone','chitin','plain','lumen','helmID','suitID','pumpID','armID','serial','crown','mouth']
black=0x141718; rubber=0x272b2b;charcoal=0x35393a;iron=0x595c5a;worn=0x80837a;olive=0x817f67;sage=0xe3d7b7;stripe=0x963c2d; copper=0x997054;seal=0x383533
rig('helmet')
# Lower clamshell and a split crown with a separately rolled rim.
surface([(-.165,.072,.086,0,.027),(-.152,.117,.133,0,.024),(-.122,.146,.162,0,.021),(-.079,.156,.184,0,.009),(-.018,.165,.191),(.023,.158,.196),(.063,.14,.16)],charcoal,'scuffed',40,.74)
surface([(.002,.16,.191),(.007,.171,.202),(.015,.173,.207),(.048,.169,.2),(.094,.153,.173),(.131,.124,.134),(.156,.095,.099),(.176,.059,.065),(.18,.012,.014),(.181,.001,.001)],sage,'scuffed',48,.91)
for j in range(3):band(0,.008+j*.007,0,.172-j*.0009,.009,black if j!=1 else iron,N=40,l=1.19,k=.88)
for side in sides:
 # Raised crown channels, running over the top of the helmet.
 for x,r,c in [(side*.018,.021,black),(side*.034,.009,iron),(side*.053,.006,black)]:
  a=np.linspace(0,pi,29)
  g=sqrt(1-(x/.174)**2)
  cable([(x,.017+g*.164*sin(q),-g*.204*cos(q)) for q in a],r,c,'plating',10,uv=(.42,2.2))
 if side>0:
  def cap(u,y):
   radius=[(.015,.173,.207),(.048,.169,.2),(.094,.153,.173),(.131,.124,.134)]
   q,rx,rz=vec(radius).T
   a=.338+u*.505
   return [(np.interp(y,q,rx)+.0014)*sin(a)**.91,y,-(np.interp(y,q,rz)+.0014)*cos(a)**.91]
  grid([[cap(u,v) for u in np.linspace(0,1,15)] for v in np.arange(.032,.0941,.002)],sage,'helmID',closed=False,flip=-1)
 # Rolled side flanges follow the rear shell.
 for k in range(2):
  cable([(side*(.135+k*.004),.009,-.137),(side*(.132+k*.004),.063,-.132),(side*(.118+k*.004),.113,-.096),(side*(.09+k*.004),.142,-.055),(side*.06,.167,.023)],.004,[seal,iron][k],N=7,L=14)
 # Side respirators, split black seals and stepped brass fasteners
 at(side*.161,-.051,.019,yaw=-side*pi/2)
 for z,w,h,d,c in [(0,.19,.173,.038,rubber),(-.019,.171,.15,.027,iron),(-.038,.157,.142,.024,black),(-.05,.13,.119,.022,charcoal)]:
  rim(0,0,z,w,h,d,min(h*.44,.056),c,N=7)
 for j in range(6):rim(0,-.029+j*.012,-.064,.082,.004,.004,.0017,black,N=2)
 for i in sides:
  for j in sides:rivet(.055*i,.05*j,-.058,.005)
 at()
 cable([(side*.156,-.108,.101),(side*.173,-.108,.023),(side*.158,-.13,-.082),(side*.1,-.125,-.148),(side*.05,-.104,-.172)],.012,black,'ribbed',10,22,uv=(1,6))
 cable([(side*.13,.019,.123),(side*.183,.014,.09),(side*.19,-.029,0),(side*.184,-.048,-.07),(side*.133,-.049,-.142),(side*.098,-.03,-.193)],.014,iron,'scuffed',10,17)
# Rear exhaust with rubber surround and stamped metal face.
for z,w,h,d,c in [(-.164,.247,.138,.043,rubber),(-.189,.225,.122,.035,iron),(-.207,.204,.113,.021,olive),(-.219,.154,.075,.015,black),(-.227,.129,.054,.007,rubber)]:
 rim(0,-.045,z,w,h,d,.024,c,'scuffed')
for j in range(7):rim(0,-.066+j*.007,-.231,.111,.0038,.006,.0016,black,N=2)
for i in sides:
 for y in [-.08,-.017]:rivet(.084*i,y,-.22,.006)
rim(0,.001,-.22,.073,.015,.013,.006,black)
tag(0,0,-.228,.015,.005,'lumen',0x82ffff)
# Offset inspection light
at(.167,.024,.092,yaw=.023,tilt=.035)
rim(.008,0,0,.082,.086,.115,.026,black)
for z,r,c in [(-.073,.035,rubber),(-.06,.043,iron),(-.035,.038,rubber),(.024,.041,charcoal),(.062,.046,copper),(.078,.042,black)]:
 cable([(0,0,z-.01,.83),(0,0,z-.008),(0,0,z+.007),(0,0,z+.011,.83)],r,c,N=20)
rim(0,0,-.084,.059,.059,.011,.029,iron,N=7)
for i in range(4):rim(0,-.012+.008*i,-.091,.034,.003,.003,.001,black,N=2)
at()
# Reinforced ear leads and a low split collar.
for side in sides:
 for j in range(2):
  cable([(side*.173,-.091,.025),(side*(.174+j*.009),-.092,-.065),(side*.145,-.094,-.133),(side*.125,-.083+j*.016,-.152),(side*.095,-.075+j*.016,-.187)],.0065,[copper,black][j],'ribbed',10,19,uv=(.5,3))
 at(side*.103,-.061,-.201,yaw=-side*.54)
 for j in range(4):
  rim(.003,-.018+j*.012,-.006,.013,.007,.009,.003,iron,N=2)
 at()
# Side-mounted optical pod with ceramic insulators and windage collars
at(.188,.012,.102,yaw=-.088,tilt=.015)
for z,r,c in [(-.087,.045,seal),(-.083,.046,copper),(-.078,.047,rubber),(-.068,.049,iron),(-.041,.044,black),(.033,.046,iron),(.05,.049,black),(.068,.052,seal),(.08,.051,iron),(.089,.049,black)]:
 cable([(0,0,z-.008,.92),(0,0,z-.006),(0,0,z+.005),(0,0,z+.007,.92)],r,c,'scuffed',24)
for j in range(5):
 rim(0,-.019+j*.009,-.094,.053,.003,.006,.0015,iron,N=2)
at()
for side in sides:
 at(side*.193,-.042,-.039,yaw=-side*1.365)
 rim(0,0,0,.119,.124,.038,.036,seal,'scuffed',6)
 for z,r,m in [(-.022,.057,iron),(-.027,.049,black),(-.031,.041,copper),(-.035,.036,black)]:
  rim(0,0,z,2*r,2*r,.008,r*.999,m,'scuffed',8)
 for k in range(10):
  a=k*pi/5
  rivet(.045*sin(a),.045*cos(a),-.034,.003,worn)
 for j in range(-3,4):
  rim(0,j*.007,-.04,.054-.004*abs(j),.003,.005,.001,iron,N=2)
 at()
 for j in range(2):
  cable([(side*.19,-.083,.013),(side*.212,-.092,-.028),(side*.193,-.128,-.078),(side*.146,-.151+j*.012,-.102),(side*.072,-.156+j*.015,-.142),(side*.062,-.09,-.168)],.007,copper if j else black,'ribbed',9,28,uv=(1,5))
# Braided seam inset below exhaust
for k in range(3):
 h=-.101-.009*k
 cable([(.11,h,-.155),(.06,h,-.188),(0,h,-.194),(-.06,h,-.188),(-.11,h,-.155)],.0054,iron if k==1 else rubber,N=7,L=19)

# Curved laminated visor. Keep the metal rim exposed and the glass recessed.
for j in range(2):
 def shield(q,y):
  return (.155*sin(q),y-.036,.026+.193*cos(q)-.61*y*y-.004*j)
 grid([[shield(q,y) for q in np.linspace(-1.07,1.07,29)] for y in np.linspace(-.07+.011*j,.057-.009*j,12)],0x193744 if not j else rubber,'plain',closed=False)
for j in [-.065,.057]:
 cable([shield(q,j) for q in np.linspace(-1.1,1.1,27)],.008,iron,N=9)
# A separate helmet lock rail and rear latch over a pressed brass rim.
for y,r,c in [(.021,.005,black),(.028,.009,0xc48849),(.039,.003,iron)]:
 cable([(.173*sp(sin(a),.91),y,-.209*sp(cos(a),.91)) for a in np.linspace(-1.4,1.4,47)],r,c,'scuffed',8)
for i in sides:
 at(.057*i,.034,-.202,yaw=-.26*i)
 rim(0,0,0,.033,.071,.024,.008,iron,'scuffed')
 rivet(0,.018,-.014,.007)
 rivet(0,-.018,-.014,.007)
 at()
# Spring antenna base, stalk, retaining bead and running diode.
at(-.154,-.021,-.103,roll=.105)
band(0,0,0,.023,.085,seal,'ribbed')
band(0,.039,0,.021,.025,iron)
cable([(0,.04,0),(-.015,.137,-.011),(-.02,.218,-.024,.57)],.006,charcoal,N=8,L=13)
bulb(-.02,.218,-.024,.006,.014,.006,0xf5be6e,'lumen',8,6)
at()
rig('torso')
fold=lambda v,u:1+.028*np.sin(78*v+4*np.sin(u*3))+.013*np.sin(152*v+6*u)
surface([(-.815,.18,.115),(-.75,.223,.139),(-.632,.205,.141),(-.52,.207,.144),(-.428,.227,.159),(-.345,.251,.177),(-.266,.27,.18),(-.169,.293,.181),(-.119,.264,.159),(-.082,.182,.135),(-.064,.132,.117)],charcoal,'suede',36,.8,detail=fold)
for j in range(6):
 band(0,-.59+j*.046,0,.222+j*.006,.046,rubber if j%2 else charcoal,'ribbed',24,.702,.8)
for j in range(4):
 band(0,-.067+j*.013,0,.173-j*.007,.024,[iron,black,iron,rubber][j],N=32,l=.94)
# Tapered spinal frame and individual recessed light sockets.
surface([(-.687,.042,.024,0,-.168),(-.657,.077,.054,0,-.183),(-.52,.103,.064,0,-.185),(-.213,.138,.087,0,-.208),(-.116,.129,.075,0,-.183),(-.077,.048,.044,0,-.167)],iron,'scuffed',20,.46)
rim(0,-.375,-.252,.137,.516,.083,.047,charcoal,'scuffed')
rim(0,-.393,-.297,.106,.417,.026,.023,black)
rim(0,-.146,-.286,.174,.104,.047,.031,iron)
rim(0,-.141,-.314,.138,.067,.023,.021,black)
tag(0,-.141,-.327,.119,.055,'pumpID')
for j in range(8):
 y=-.216-.048*j
 for i in sides:
  at(i*(.079-.0033*j),y,-.298+.001*j,yaw=-i*.32)
  rim(0,0,0,.038,.038,.052,.009,iron,'scuffed')
  rivet(0,0,-.027,.007)
  at()
 rim(0,y,-.312,.102-.003*j,.037,.021,.016,iron)
 rim(0,y,-.323,.094-.003*j,.031,.015,.014,black)
rim(0,-.626,-.262,.087,.072,.036,.029,iron)
rivet(0,-.625,-.282,.023,copper)
for i in sides:
 # Compressor packs angle inwards towards lower back.
 at(i*.164,-.337,-.188,roll=-i*.169,yaw=-i*.32,tilt=.129)
 rim(0,0,.018,.149,.46,.167,.065,rubber,'suede')
 rim(0,0,-.02,.137,.415,.149,.048,iron,'scuffed')
 rim(0,.009,-.081,.117,.39,.071,.04,olive if i==1 else iron,'scuffed')
 rim(0,-.025,-.114,.094,.258,.023,.024,black)
 for j in range(15):
  y=-.127+.014*j
  rim(0,y,-.13,.074,.009,.013,.003,iron if i>0 else charcoal,N=2)
 rim(0,.122,-.114,.097,.088,.017,.014,charcoal)
 tag(0,.121,-.124,.078,.068,'suitID' if i>0 else 'armID')
 if i<0:
  for j in range(2):tag(0,.059+j*.009,-.13,.041,.004,'lumen',0xffcb79)
 for j in sides:
  rivet(.048*j,.179,-.102,.005)
  rivet(.042*j,-.151,-.124,.006)
  cable([(.055*j,-.117,-.103),(.055*j,.123,-.103),(.043*j,.17,-.103)],.0045,copper,N=6,L=6)
 rim(0,-.179,-.103,.067,.038,.014,.016,black)
 tag(0,-.179,-.111,.055,.019,'armID')
 at()
 # Hoses loop over each shoulder and feed individual sockets.
 for j in range(3):
  line=[(i*(.05+j*.014),-.184,-.267),(i*(.079+j*.012),-.114,-.251),(i*(.118+j*.012),-.084+j*.016,-.219),(i*(.186+j*.01),-.091+j*.018,-.186),(i*(.227+j*.013),-.124,-.177),(i*(.24+j*.012),-.202,-.139),(i*(.222+j*.013),-.359,-.133),(i*(.166+j*.014),-.512,-.143),(i*.121,-.559,-.153)]
  cable(line,[.019,.011,.006][j],[charcoal,iron,black][j],['ribbed','plating','scuffed'][j],10,32,uv=(1,6))
 for j in range(2):
  cable([(i*(.229-j*.032),-.443,-.145),(i*(.183-j*.029),-.517,-.191),(i*.099,-.568,-.21),(i*.056,-.638,-.166)],.011,j and iron or rubber,'ribbed',9,20,uv=(1,3))
 bulb(.231*i,-.188,-.075,.119,.101,.15,olive,'scuffed',20,12,.78)
 for j in range(3):
  at(i*(.069+j*.076),-.696,-.158+j*.021,yaw=-i*(.18+.27*j))
  rim(0,0,0,.075,.137,.076,.017,rubber,'suede')
  rim(0,.032,-.041,.074,.059,.015,.013,charcoal,'suede')
  rivet(0,.025,-.049,.007)
 at()
# Pressure return harness. Corrugated, clipped to the upper corners of the pack.
for i in sides:
 path=[(.071,-.165,-.294),(.106,-.127,-.302),(.147,-.071,-.267),(.205,-.07,-.227),(.26,-.132,-.177),(.277,-.192,-.168),(.264,-.261,-.183)]
 arc=CubicSpline(np.arange(7),path,bc_type='natural')
 cord=[]
 for k in range(103):
  x,y,z=arc(k/17)
  cord.append((x*i,y,z,1 if k%3 else .84))
 cable(cord,.017,0x393938,'ribbed',10,uv=(1,5))
 for a in [.29,.57,3.41,5.13]:
  cable([(i*x,y,z,q) for (x,y,z),q in zip(arc([a-.127,a-.096,a+.096,a+.127]),[.8,1,1,.8])],.021,copper if a<1 else iron,N=12)
 for j in range(2):
  cable([(i*.066,-.568,-.286),(i*(.126+j*.01),-.553+j*.014,-.272),(i*(.178+j*.014),-.496,-.238),(i*(.208+j*.011),-.401,-.228),(i*(.24+j*.01),-.316,-.222),(i*.233,-.237,-.205)],.007,[rubber,0x734734][j],'plating',9,21)
 for j in range(3):
  rim(i*.077,-.58+j*.012,-.29,.023,.008,.018,.003,iron,N=2)
# Buckled high-pressure induction line over the left shoulder
for i in sides:
 for j in range(3):
  tube=[(.082,-.152,-.305),(.112,-.097,-.278),(.151,-.073,-.227),(.219,-.1,-.168),(.263,-.155,-.139),(.262,-.185,-.123)]
  cable([(x*i,y+.009*j,z-.012*j) for x,y,z in tube],.007,[copper,seal,iron][j],'ribbed',9,28,uv=(1,3))
 for idx in range(4):
  at(i*(.239-.01*idx),-.24-.053*idx,-.211,-.16*i,-.72*i)
  rim(0,0,0,.048,.05,.098,.009,black,'suede')
  rim(0,0,-.05,.036,.025,.009,.006,copper if idx==0 else iron,'scuffed')
  rivet(0,0,-.054,.0064)
 at()
for j in range(6):
 at(-.168-.006*j,-.307+.032*j,-.287-.002*j,-.031,.31,.15)
 rim(.015,.015,-.005,.032,.028,.04,.006,charcoal)
 rim(.014,.014,-.026,.018,.016,.009,.006,iron if j%2 else copper)
at()
# Auxiliary oxygen cell sits outside of the main harness on the left.
at(-.246,-.356,-.253,roll=.133)
surface([(-.212,.003,.003),(-.196,.048,.051),(-.153,.069,.067),(.116,.069,.067),(.16,.056,.055),(.173,.032,.031),(.187,.023,.022)],0xd1c094,'scuffed',28)
for y in [-.171,-.115,.053,.099,.117,.185]:
 band(0,y,0,.072 if y<.18 else .032,.023,rubber if y<.09 else copper,'ribbed',22)
rim(0,-.024,-.061,.096,.116,.023,.014,charcoal)
tag(0,-.024,-.074,.088,.08,'pumpID')
band(0,.208,0,.024,.042,iron)
at()
cable([(-.266,-.142,-.252),(-.283,-.095,-.27),(-.227,-.066,-.274),(-.144,-.093,-.289),(-.092,-.148,-.283)],.011,0xb58442,'ribbed',10,31,uv=(1,3))
for i in sides:
 for j in range(3):
  cable([(i*.091,-.162-.012*j,-.292),(i*.143,-.165-.019*j,-.326),(i*.198,-.154-.024*j,-.324),(i*.24,-.153-.024*j,-.292),(i*.278,-.166-.015*j,-.193)],.008,[seal,copper,rubber][j],'ribbed',9,22)
# Service coupler with a recessed pressure dial on the right harness.
at(.211,-.313,-.332,yaw=-.29,roll=-.12)
for z,r,c in [(0,.075,black),(-.019,.071,iron),(-.028,.066,copper),(-.035,.058,rubber)]:
 rim(0,0,z,2*r,2*r,.022,r*.98,c,'scuffed',8)
for j in range(15):
 a=(j-7)*.3
 bulb(.045*sin(a),.045*cos(a),-.048,.0038,.0041,.0022,0xfe9154 if j>11 else 0x9ef8f9,'lumen',6,5)
cable([(0,0,-.048),(.026,.024,-.051)],.0034,0xffd887,'lumen',8)
rivet(0,0,-.049,.009)
at()
rig('tether')
for j in range(2):
 cord=[(.254,-.232,-.244),(.27+.02*j,-.246,-.331),(.267+.02*j,-.324,-.388),(.237+.019*j,-.412,-.394),(.139+.033*j,-.538,-.357),(.093+.016*j,-.561,-.295)]
 cable(cord,.014-j*.004,black if j==0 else copper,'ribbed',10,48,uv=(1,6))
for j in range(3):rim(.244,-.391+.012*j,-.395,.066,.012,.037,.005,iron,N=3)
rig('gauge')
rim(0,0,0,.083,.023,.011,.011,0x62eeee,'lumen',6)
rig('sleeves')
for i in sides:
 at(.319*i,-.191,0,-.01+i*.39,.24 if i>0 else .62,-.47)
 bulb(0,-.15,0,.125,.225,.123,charcoal,'suede',24,23,.93,detail=fold)
 for j in range(3):
  y=-.159-.036*j
  band(0,y,0,.129,.034,[black,rubber,iron][j],'ribbed',18)
 for j in range(5):
  a=(j-2)*.465
  bulb(.152*sin(a),.031,-.169*cos(a),.009,.009,.011,iron,'plating',9,6)
 # Curved pauldrons with flanged edges, sealing rings and identification enamel.
 for j in range(3):
  r=.156-j*.006
  y=-.083+j*.048
  surface([(y-.006,r*.93,r*.97),(y,r,r*1.07),(y+.012,r,r*1.07),(y+.021,r*.98,r*1.05),(y+.063,r*.918,r*.97)],(charcoal,stripe,iron)[j],'scuffed',30,.73)
  band(0,y+.006,0,r+.002,.012,worn if j==2 else rubber,N=28,l=1.07,k=.79)
 surface([(.045,.149,.161),(.061,.146,.154),(.09,.131,.138),(.116,.094,.116),(.121,.071,.089),(.131,.03,.057),(.134,.001,.001)],olive,'scuffed',30,.72)
 for k in range(2):
  x=i*(.03+.048*k)
  cable([(x,.032,-.165),(x,.095,-.136),(x,.122,-.084),(x,.13,.017),(x,.096,.125),(x,.016,.164)],.009,iron if k==0 else rubber,'plating',10,17)
 rim(0,-.051,-.159,.107,.072,.019,.014,rubber)
 tag(0,-.051,-.17,.095,.053,'armID')
 for k in sides:rivet(.044*k,-.077,-.17,.004)
 at()
 # asymmetric shoulder keeper with recessed locking pin
 at(.32*i,-.191,0,-.01+i*.39,.24 if i>0 else .62,-.47)
 for j in range(2):
  x=-i*(.094+.009*j)
  cable([(x,.012,-.135),(x,.062,-.115),(x,.094,-.077),(x,.098,.023),(x,.058,.121),(x,.014,.14)],.007,seal if j else worn,'scuffed',9,18)
 rim(-i*.051,.029,-.151,.06,.043,.032,.012,black,'scuffed')
 rim(-i*.051,.029,-.17,.041,.027,.01,.01,iron,'scuffed')
 rivet(-i*.051,.029,-.177,.01,worn)
 at()
 # Ceramic shoulder guard with overlapping bonded strips and keeper bolts.
 at(.319*i,-.191,0,-.01+i*.39,.24 if i>0 else .62,-.47)
 for j in range(3):
  u=(j-1)*.032
  cable([(u,-.016,-.169),(u,.042,-.162),(u,.113,-.11),(u,.137,-.03),(u,.132,.048),(u,.083,.124)],.017,0xd4bc8b if j!=1 else 0xbe692c,'scuffed',10,21,profile=.55)
 for j in range(4):rivet(-.04+j*.026,.016,-.176,.005)
 at()
 # Flexible elbows, cloth corrugations and pressure cuffs
 x=i*.443
 z=.202 if i>0 else .237
 bulb(x,-.447,z,.106,.114,.123,rubber,'suede',18,12,.94,detail=fold)
 bulb(x,-.452,z-.059,.104,.109,.085,iron,'scuffed',18,9,.8)
 cable([(x,-.445,z),(.334*i,-.39,z+.113),(.291 if i>0 else -.058,-.306,.364 if i>0 else .491),(.269,-.258,.42 if i>0 else .665)],.092,charcoal,'suede',14,17,.044)
 bulb(.275,-.251,.414 if i>0 else .674,.083,.088,.102,rubber,'suede')
 for j in range(3):
  band(x,-.402+j*.019,z-.052-j*.012,.103,.014,[iron,seal,rubber][j],'ribbed',20,.86,.82)
 for j in range(2):
  q=.066+j*.017
  cable([(x+q*i,-.421,z-.057),(x+q*i,-.478,z-.077),(x+.04*i,-.538,z-.029),(x,-.538,z+.071)],.009,iron if j==0 else seal,N=9,L=14)
 # Knuckle guards and pressure-glove digits closing around the tool.
 for j in range(4):
  y=-.199-.034*j;u=.279+i*.054;z=.426 if i>0 else .644
  curve=[(u,y,z-.031,.94),(u+i*.015,y+.004,z+.033,1.09),(u-i*.002,y+.002,z+.074),(u-i*.05,y-.005,z+.085,.9),(u-i*.083,y-.018,z+.067,.65)]
  cable(curve,.0208,rubber,'suede',10,14,.036)
  bulb(u+i*.019,y+.003,z+.048,.018,.016,.022,iron,'scuffed',10,7,.78)
 cable([(.272-i*.039,-.272,z-.029),(.275-i*.076,-.23,z+.011),(.27-i*.069,-.191,z+.022),(.286-i*.045,-.189,z+.046,.31)],.026,charcoal,'suede',10,11)
# Recovery tool. Separate rear power block, induction coils and exposed contacts.
rig('inductor')
at(.29,-.195,.49,tilt=.01)
for x,y,z,w,h,l,b,c in [(0,0,.14,.137,.154,.535,.029,iron),(0,0,.057,.144,.134,.316,.027,seal),(0,.011,-.046,.157,.142,.158,.033,black),(0,-.019,-.048,.153,.133,.155,.026,charcoal),(0,.048,-.13,.139,.071,.041,.015,iron),(0,.05,-.149,.112,.046,.019,.013,black),(0,.053,.018,.093,.095,.169,.022,seal)]:
 rim(x,y,z,w,h,l,b,c,'scuffed',5)
for j in range(4):
 rim(-.034+j*.023,.052,-.159,.013,.019,.003,.0027,0x81ffff,'lumen',3)
for i in sides:
 for j in range(2):
  cable([(i*.048,-.002+.03*j,-.115),(i*.079,.012+.03*j,-.1),(i*.084,.009+.03*j,.089),(i*.072,.011+.03*j,.17),(i*.057,.034+.03*j,.282)],.009,[copper,seal][j],'ribbed',8,12)
 for j in range(2):rivet(i*.064,.044*j-.027,-.132,.006)
for j in range(9):
 rim(0,.065,.085+.029*j,.138,.051,.017,.011,iron if j%3 else copper,'scuffed',3)
for z,r,m in [(.32,.086,seal),(.37,.073,iron),(.48,.066,black),(.532,.07,copper),(.558,.068,black)]:
 cable([(0,0,z-.058,.91),(0,0,z-.051),(0,0,z+.018),(0,0,z+.023,.94)],r,m,'scuffed',18)
at()
rig('upperleg')
bulb(0,-.178,0,.128,.267,.135,charcoal,'suede',20,18,.87,detail=fold)
rim(0,-.162,-.106,.156,.211,.07,.043,iron,'scuffed')
band(0,-.267,0,.127,.033,black,'ribbed')
rig('boot')
bulb(0,-.151,0,.111,.228,.119,rubber,'suede',16,13)
rim(0,-.367,.071,.193,.157,.333,.041,black,'scuffed')
rim(0,-.413,.069,.208,.048,.346,.021,rubber,'ribbed')
for j in range(7):
 for i in sides:
  at(i*.051,-.442,-.073+j*.046,.242*i)
  rim(0,0,0,.099,.017,.033,.005,charcoal,'suede',2)
at()
bulb(0,-.347,.183,.099,.065,.073,iron,'scuffed',18,9,.67)
for j in range(4):band(0,-.253+.047*j,0,.118,.033,charcoal,'ribbed',16)


# Organic forms. The torso and head have different motion, and each arm and
# digit folds around independent joints. Offset the rows to avoid a tiled shell.
blood=0xb04639; flesh=0xbc9690; hide=0x89777a; hoof=0x605458; chalk=0x9b8b82; pearl=0xe8dbbb
mottle=lambda y,u:1+.042*np.sin(8*u+y*17)+.027*np.cos(22*u-y*5)+.021*np.sin(43*y-u*6)
def sinew(path,r,c=flesh,N=10,L=11,b=.067,t='chitin'):
 cable(path,r,c,t,N,L,b,uv=(.88,1))
def thorn(path,r,c=chalk,N=10,L=10):
 cable(path,r,c,'bone',N,L,.065)
rig('thorax')
surface([(-.527,.029,.059,0,-.09),(-.451,.154,.145,0,-.101),(-.365,.211,.159,0,-.077),(-.291,.181,.171,0,-.029),(-.19,.237,.194),(-.075,.281,.203),(.033,.325,.225),(.173,.439,.238,0,-.028),(.256,.505,.244,0,-.086),(.333,.435,.221,0,-.131),(.404,.265,.184,0,-.167),(.436,.064,.115,0,-.172)],flesh,'chitin',32,.95,detail=mottle)
for i in sides:
 for j in range(7):
  h=.245-.077*j+.012*i+.018*sin(j*2+i);w=.409-.034*j+.019*sin(4*j-i)
  path=[(i*w*.62,h+.059,-.202,.4),(i*w,h+.068,-.031,1.22),(i*w*.856,h+.019,.119,1),(i*w*.566,h-.055,.2-.007*j,.84),(i*(.021+.023*sin(j*1.37)),h-.111-.033*cos(j+i),.236-.005*j,.24)]
  sinew(path,.055-j*.0025,flesh,9,13)
  thorn([(x,y+.009,z+.026,w*.73) for x,y,z,w in path],.033-j*.0017,0x8b7770,8,13)
  for k in range(2):
   a=.017*k
   sinew([(x,y-.021-a,z+.016,w) for x,y,z,w in path],.009,0xbd7c78,5,9)
 for j in range(4):
  x=.246+.061*j;h=.26+.05*j
  sinew([(i*.12,.154,.07),(i*x,h,-.073,1.2),(i*(x+.144),h+.085,-.153,.74),(i*(x+.197),h+.146,-.285,.05)],.082,hide)
 # Dorsal quills and ragged webbing at the shoulder.
 for j in range(5):
  x=.225+.072*j;h=.286+.041*cos(2*j+i)
  end=(x+.095+j*.065,h+.32+.122*sin(j*1.54+i*.31),-.27-.095*sin(j*2.1))
  thorn([(i*x,h,-.08,.92),(i*(x+.031),h+.107,-.077,1.13),(i*(x+.077),h+.193,-.079,.51),(i*end[0],end[1],end[2],.002)],.061-j*.004,0x806d67)
  sinew([(i*.23,.097,.143),(i*x,h-.018,.044,1.21),(i*(x+.027),h+.127,-.091,.027)],.037,hide,7)
 for j in range(9):
  q=.15+.038*j
  sinew([(i*q,.26,-.123),(i*(q+.04),.31,.021),(i*(q+.031),.207,.129),(i*(q-.077),.08,.21,.005)],.017,[blood,hide,hoof][j%3],7)
 for j in range(6):
  x=i*(.04+.035*j)
  sinew([(x,.142,.187),(x*1.3,.045,.224),(x*.92,-.07,.259,.7),(x*.39,-.137-.17*cos(2.3*j+i),.246,.02)],.009,0x873331,7)
 for j in range(4):
  x=.042+.042*j
  sinew([(i*x,-.42,-.007),(i*(x+.029),-.323,.119),(i*.178,-.224,.143,.55),(i*.201,-.069,.133,.016)],.032,blood,7)
for j in range(11):
 y=-.387+j*.069
 bulb(0,y,-.206-.15*max(0,y*2),.089,.054,.098,hide,'bone',9,5)
 thorn([(0,y,-.237),(0,y+.033,-.316),(0,y+.105,-.439-.013*j,.002)],.044,hoof,7,6)
for j in range(4):
 y=-.18+.077*j
 bulb(.013*sin(j*5),y,.201,.047,.069,.054,0xbf8179,'chitin',12,7,detail=mottle)
# Exposed side of the chest. Ribs end at irregular lengths beside the sternum.
for i in sides:
 for j in range(6):
  h=.182-j*.069
  a=(.373-j*.034)
  thorn([(i*a,h+.126,.041,.4),(i*a,h+.042,.166,1.07),(i*a*.74,h-.023,.226),(i*a*.45,h-.06,.269,.72),(i*(.023+.068*abs(sin(3*j+i*.78))),h-.081,.304,.012)],.023,0xd7b691,9,14)
for j in range(8):
 x=.231+.035*j
 thorn([(x,.31,.017,.58),(x+.041,.458,-.01,1.22),(x+.047,.595,-.059,.79),(x+.16,.811+.166*sin(j*1.683),-.161,.24),(x+.279,.872+.163*sin(j*1.68),-.273,.002)],.044,0xb5a285,9,18)
for j in range(5):
 x=.342+.037*j
 sinew([(-x,.34,.032),(-x-.023,.361,.108),(-x-.114,.227,.166),(-x-.133,.095,.191),(-x-.153,-.076-.052*j,.117,.02)],.023,0x984e46,9,16)
rig('skull')
# Narrow nasal bridge and torn cheek arches surrounding an open, irregular maw.
bulb(0,.082,-.046,.193,.229,.205,hide,'chitin',28,21,.89,mottle)
bulb(0,-.023,.141,.126,.143,.106,0x3c1116,'mouth',24,14)
bulb(0,.185,.105,.109,.163,.114,0x8f7f75,'bone',24,18,.95,mottle)
for i in sides:
 # Twin tapered crests follow the temples and fork outward.
 for j in range(3):
  x=.037+.048*j
  horn=[(i*x,.094,.19-.024*j,.36),(i*(x+.013),.181,.148-.024*j,1.12),(i*(x+.043),.305,.023-.028*j,.73),(i*(x+.093),.407-.041*j,-.115,.41),(i*(x+.181),.451-.043*j+.025*i,-.311,.001)]
  thorn(horn,.052,0x716463,11,17)
  sinew([(x+.026*i,y,z+.022*w,w*.67) for x,y,z,w in horn],.02,hide,7,17)
 for j in range(3):
  thorn([(i*.113,.011,.136),(i*.175,.055,.117,1.39),(i*.231,.098,-.036,.78),(i*(.274+j*.084),.201+j*.083,-.141-.05*j,.001)],.042,0x9b8280)
 # orbital ridge and a deep set of luminous pits
 sinew([(i*.003,.115,.221),(i*.071,.124,.203),(i*.143,.173,.155),(i*.195,.24,.033,.02)],.033,0x977675,9,15)
 for j in range(2):
  x=i*(.083+.043*j)
  bulb(x,.107+.022*j,.192-.029*j,.047,.03,.03,0x3f2728,'mouth',12,7)
  bulb(x,.111+.021*j,.212-.03*j,.024-.007*j,.018,.016,0x291b1a,'plain',14,10)
  bulb(x,.112+.021*j,.226-.03*j,.013-.003*j,.009,.005,0xe98451,'lumen',11,8)
  bulb(x+.003*i,.111+.021*j,.231-.03*j,.003,.008,.003,0x271417,'plain',9,7)
  bulb(x-.004,.115+.021*j,.231-.03*j,.003,.003,.002,0xf6f8ec,'lumen',7,5)
 for j in range(4):
  sinew([(i*.167,.065-.03*j,.021),(i*.154,.026-.031*j,.139),(i*.119,-.03-.035*j,.206),(i*(.104+.026*j),-.208-.035*j,.28,.006)],.027,[hide,hoof,hide,flesh][j],10,15)
 for j in range(3):
  thorn([(i*.167,.057,.062),(i*.153,-.032,.172),(i*(.111+.047*j),-.123,.251),(i*(.128+.047*j),-.209-.054*sin(j*4+i),.296,.002)],.025,0x8f7c6c)
 # Upper gum, splintered teeth and doubled canines
 sinew([(0,.099,.224),(i*.052,.086,.241),(i*.1,.049,.219),(i*.118,-.031,.21)],.026,blood,10,14)
 for j in range(9):
  a=j*.167+.068
  x=i*.109*sin(a);y=.103*cos(a)-.011;z=.242-.032*sin(a)
  thorn([(x,y,z),(x*1.05,y-.023,z+.016,.77),(x*.8,y-.053-.019*sin(j*2.37+i)-.077*(j==6),z+.028,.002)],.009+.006*(j==6),pearl,6,7)
 for j in range(3):
  sinew([(i*.09,.016,.216),(i*(.088+j*.01),-.056,.236),(i*(.08+.018*j),-.162-j*.021,.225,.005)],.004,0xdea198,5,8)
# Lower face surrounded by a folded cheek membrane, barbs and whisker roots.
for i in sides:
 for j in range(4):
  x=.12+.011*j
  sinew([(i*.093,.184,.08),(i*.19,.131,.075),(i*(x+.04),.058,.15),(i*x,-.067,.198),(i*(x+.038),-.174-.022*j,.292+.021*j,.003)],.016,[hoof,hide,hide,flesh][j],8,13)
 for j in range(3):
  x=.11+.015*j
  thorn([(i*x,.15,.204),(i*(x+.046),.205,.144,.9),(i*(x+.13),.31-.046*j,.057,.33),(i*(x+.198),.373-.05*j,-.062,.002)],.024,0x857169,7,10)
 for j in range(5):
  a=j*1.26
  bulb(i*(.084+.017*sin(a)),.045+.018*cos(a),.23,.01,.014,.015,0x6a3232,'chitin',9,6)

# Split uneven frontal bone plates and recessed sockets above the maxilla.
for i in sides:
 thorn([(i*.009,.104,.228,.57),(i*.045,.19,.217,1.09),(i*.078,.269,.142,.86),(i*.092,.36,.043,.41),(i*.133,.396+.044*i,-.076,.003)],.048,0xc5b597,12,20)
 for j in range(4):
  y=.197+.031*j
  z=.241-.021*j
  bulb(i*(.036+.01*j),y,z,.014,.018,.018,0x382025,'mouth',10,7)
  bulb(i*(.036+.01*j),y,z+.016,.007,.011,.006,0xefa64e if (i>0 and j<2) else 0x5c2920,'lumen' if (i>0 and j<2) else 'chitin',9,6)
 for j in range(3):
  x=.098+.017*j
  thorn([(i*x,.042,.205),(i*(x+.038),.051,.246,1.04),(i*(x+.046),-.053,.3,.72),(i*(x+.032),-.156-j*.036,.324,.29),(i*(x-.029),-.19-j*.038,.313,.001)],.019+.003*j,0xe2c998,9,16)
 for j in range(6):
  r=j*.013
  sinew([(i*(.097+r),.116,.173),(i*(.128+r),.103,.226),(i*(.16+r),.052,.23),(i*(.184+r),-.059-j*.034,.187,.56),(i*(.142+r),-.138-j*.049+.038*i,.18,.008)],.008,0xb54d40,7,13)
rig('jaw')
cable([(.0,-.073,-.013,.46),(.011,-.056,.037,1.04),(.019,-.054,.11,.82),(-.006,-.074,.16,.63),(-.023,-.106,.202,.36),(-.009,-.161,.218,.03)],.052,0xc34c4a,'mouth',11,16,.021)
for i in sides:
 sinew([(0,-.087,.17),(i*.052,-.091,.156),(i*.1,-.08,.144),(i*.14,-.029,.083)],.024,blood,8,11)
 sinew([(i*.125,.078,-.04),(i*.149,.009,.066),(i*.117,-.08,.145),(i*.044,-.096,.186),(0,-.102,.19)],.041,0xad887d,8,13)
 for j in range(6):
  x=.019+j*.019
  thorn([(i*x,-.098,.19-x*.28),(i*x,-.061,.198-x*.3,.76),(i*x*.88,.014+.038*cos(j*2.4),.156,.003)],.014,pearl,6,6)
thorn([(0,-.09,.188),(0,-.133,.199),(0,-.217,.213,.002)],.024,hoof,6,8)
rig('humerus')
sinew([(0,.041,0,.48),(.08,.001,0,1.17),(.176,-.132,-.009,.76),(.256,-.309,-.024,.55),(.237,-.418,0,.47)],.153,hide,17,15)
for j in range(7):
 a=2*pi*j/7;x=cos(a);z=sin(a)
 sinew([(.023,.054,z*.083,.4),(.117+x*.113,-.079,z*.113),(.211+x*.104,-.248,z*.101,.9),(.242+x*.054,-.412,z*.047,.31)],.034,flesh,8,11)
thorn([(.066,.053,-.016),(.169,.137,.009),(.284,.216,.021,.68),(.456,.383,.016,.001)],.102,0x947e76)
for j in range(6):
 a=j*1.047
 thorn([(.083+.086*sin(a),-.057,.082*cos(a)),(.185+.075*sin(a),.082,.089*cos(a),1.14),(.284+.054*sin(a),.168,.084*cos(a),.65),(.36+.052*sin(a),.28+.034*sin(3*a+.9),.04*cos(a),.001)],.028,0x897570,8,11)
for j in range(3):
 thorn([(.25,-.319,.039),(.332,-.239+j*.057,.043),(.443,-.116+j*.087,-.065,.001)],.044,hide)
bulb(.235,-.409,0,.093,.127,.11,0x9f8478,'bone',12,7)
rig('forearm')
for j in range(6):
 x=cos(j*pi/3);z=sin(j*pi/3)
 sinew([(.023*x,.032,0),(.032+.077*x,-.093,.058+.088*z,1.5),(.07*x,-.283,.162+.078*z),(.054*x,-.365,.2+.048*z,.68)],.046,0xb28b8b,8,10)
bulb(.007,-.386,.217,.133,.125,.106,0xcaa1a4,'chitin',14,9,.91,mottle)
for j in range(4):
 x=-.109+.074*j
 y=-.642-.115*sin(j*1.02)
 sinew([(x*.68,-.333,.22),(x,-.422,.269),(x*1.37,-.473,.298,.74)],.049,flesh,8,8)
 thorn([(x*1.31,-.466,.298),(x*1.64,-.543,.313),(x*1.68,y,.381,.55),(x*1.26,y-.039,.524,.001)],.039,0x897671,9,12)
thorn([(-.044,-.367,.217),(-.145,-.421,.318),(-.182,-.461,.463,.6),(-.139,-.53,.535,.001)],.045)
for j in range(6):
 x=-.071+j*.029
 sinew([(x*.24,-.04,.06),(x,-.163,.225),(x,-.335,.304),(x*1.34,-.452,.295,.002)],.013,hide,7,9)
# Split carpal crest and barbed ulnar ridge
for j in range(4):
 h=-.066-.057*j
 thorn([(.021,h,.055),(.118,h-.012,.091),(.179,h+.076,.067,.6),(.214,h+.197-.024*j,-.035,.001)],.034,0x715e57,8,9)
for j in range(4):
 x=.099-.063*j
 sinew([(x,-.056,.008),(x+.032,-.13,.138),(x+.016,-.213,.194),(x,-.348,.313,.002)],.019,0x917773,8,10)

rig('haunch')
sinew([(0,0,0,.47),(.091,-.108,.044),( .121,-.21,.1,.78),(.156,-.303,.149,.55)],.158,flesh,13,16)
for j in range(7):
 u=j*pi*2/7;x=cos(u);z=sin(u)
 sinew([(.013*x,.021,.026*z),(.071+x*.133,-.098,.04+.129*z),(.132+x*.099,-.225,.091+z*.108,.85),(.156+.061*x,-.329,.149+.066*z,.19)],.031,hide,6,9)
bulb(.15,-.327,.167,.088,.11,.109,hoof,'bone',14,8)
rig('hock')
sinew([(0,0,0),(.029,-.142,-.139),(.051,-.289,-.264,.69),(.045,-.386,-.122,.58),(.046,-.474,-.046,.54)],.101,hide,12,14)
for i in sides:
 thorn([(.044*i,0,0),(.064*i,-.129,-.112),(.061*i,-.274,-.228,.6),(.03*i,-.416,-.077,.02)],.027,0xb19984)
for j in range(3):
 x=.047+.071*(j-1)
 thorn([(.052,-.401,-.085),(x,-.448,.005),(x*1.29,-.452,.13,.59),(x*1.42,-.49,.186,.01)],.046,0xa98e76)
rig('mantle')
# Curved lateral laminae, individually profiled, on runner variant.
for j in range(5):
 h=.25-.05*j
 q=.985-.008*j*j
 sinew([(.233,h,-.085),(.373,h+.131,-.074),(.568,h+.182,.034,.66),(q-.125,h+.151-.031*j,.172,.096)],.071,hide,10,17)
 thorn([(.22,h,-.067),(.374,h+.103,-.035),(.558,h+.188,.076,.79),(q-.219,h+.263-.021*j,.188,.49),(q,h+.386-.035*j,.344,.001)],.043,0x99877a,10,17)
 for k in range(3):
  a=.498+k*.067
  thorn([(a,h+.148,.043),(a+.045,h+.229,.068,.66),(a+.074,h+.376-.04*j,.109,.002)],.021,hide,6,7)

rig('diadem')
# Curved bony scythe with an inner serrated edge.
plan=[(.271,.31,-.197,.76),(.622,.58,-.139,1),(.976,.684,.041,.98),(1.108,.464,.184,.8),(.984,.113,.379,.53),(.718,-.146,.574,.36),(.368,-.213,.622,.001)]
sinew(plan,.115,0xa78b86,16,32)
for j in range(8):
 a=j*pi/4
 thorn([(x+.078*w*sin(a),y+.064*w*cos(a),z+.085*w*cos(a),w) for x,y,z,w in plan],.029,0xa99188,7,31)
curve=CubicSpline(np.arange(len(plan)),plan,bc_type='natural')
for i in sides:
 for u in np.linspace(1.4,5.1,11):
  x,y,z,w=curve(u);a=(u-1.43)*.92
  thorn([(x,y,z),(x+i*.096*sin(a),y+i*.112*cos(a),z+.04,.66),(x+i*.195*sin(a),y+i*.191*cos(a),z+.118,.01)],w*.044,pearl,7,7)
coarse=True
rig('thorax')
surface([(-.527,.029,.059,0,-.09),(-.451,.154,.145,0,-.101),(-.365,.211,.159,0,-.077),(-.291,.181,.171,0,-.029),(-.19,.237,.194),(-.075,.281,.203),(.033,.325,.225),(.173,.439,.238,0,-.028),(.256,.505,.244,0,-.086),(.333,.435,.221,0,-.131),(.404,.265,.184,0,-.167),(.436,.064,.115,0,-.172)],flesh,'chitin',32,.95,detail=mottle)
for i in sides:
 for j in range(7):
  h=.245-.077*j+.012*i+.018*sin(j*2+i);w=.409-.034*j+.019*sin(4*j-i)
  path=[(i*w*.62,h+.059,-.202,.4),(i*w,h+.068,-.031,1.22),(i*w*.856,h+.019,.119,1),(i*w*.566,h-.055,.2-.007*j,.84),(i*(.021+.023*sin(j*1.37)),h-.111-.033*cos(j+i),.236-.005*j,.24)]
  sinew(path,.055-j*.0025,flesh,9,13)
  thorn([(x,y+.009,z+.026,w*.73) for x,y,z,w in path],.033-j*.0017,0x8b7770,8,13)
  for k in range(2):
   a=.017*k
   sinew([(x,y-.021-a,z+.016,w) for x,y,z,w in path],.009,0xbd7c78,5,9)
 for j in range(4):
  x=.246+.061*j;h=.26+.05*j
  sinew([(i*.12,.154,.07),(i*x,h,-.073,1.2),(i*(x+.144),h+.085,-.153,.74),(i*(x+.197),h+.146,-.285,.05)],.082,hide)
 # Dorsal quills and ragged webbing at the shoulder.
 for j in range(5):
  x=.225+.072*j;h=.286+.041*cos(2*j+i)
  end=(x+.095+j*.065,h+.32+.122*sin(j*1.54+i*.31),-.27-.095*sin(j*2.1))
  thorn([(i*x,h,-.08,.92),(i*(x+.031),h+.107,-.077,1.13),(i*(x+.077),h+.193,-.079,.51),(i*end[0],end[1],end[2],.002)],.061-j*.004,0x806d67)
  sinew([(i*.23,.097,.143),(i*x,h-.018,.044,1.21),(i*(x+.027),h+.127,-.091,.027)],.037,hide,7)
 for j in range(9):
  q=.15+.038*j
  sinew([(i*q,.26,-.123),(i*(q+.04),.31,.021),(i*(q+.031),.207,.129),(i*(q-.077),.08,.21,.005)],.017,[blood,hide,hoof][j%3],7)
 for j in range(6):
  x=i*(.04+.035*j)
  sinew([(x,.142,.187),(x*1.3,.045,.224),(x*.92,-.07,.259,.7),(x*.39,-.137-.17*cos(2.3*j+i),.246,.02)],.009,0x873331,7)
 for j in range(4):
  x=.042+.042*j
  sinew([(i*x,-.42,-.007),(i*(x+.029),-.323,.119),(i*.178,-.224,.143,.55),(i*.201,-.069,.133,.016)],.032,blood,7)
for j in range(11):
 y=-.387+j*.069
 bulb(0,y,-.206-.15*max(0,y*2),.089,.054,.098,hide,'bone',9,5)
 thorn([(0,y,-.237),(0,y+.033,-.316),(0,y+.105,-.439-.013*j,.002)],.044,hoof,7,6)
for j in range(4):
 y=-.18+.077*j
 bulb(.013*sin(j*5),y,.201,.047,.069,.054,0xbf8179,'chitin',12,7,detail=mottle)
# Exposed side of the chest. Ribs end at irregular lengths beside the sternum.
for i in sides:
 for j in range(6):
  h=.182-j*.069
  a=(.373-j*.034)
  thorn([(i*a,h+.126,.041,.4),(i*a,h+.042,.166,1.07),(i*a*.74,h-.023,.226),(i*a*.45,h-.06,.269,.72),(i*(.023+.068*abs(sin(3*j+i*.78))),h-.081,.304,.012)],.023,0xd7b691,9,14)
for j in range(8):
 x=.231+.035*j
 thorn([(x,.31,.017,.58),(x+.041,.458,-.01,1.22),(x+.047,.595,-.059,.79),(x+.16,.811+.166*sin(j*1.683),-.161,.24),(x+.279,.872+.163*sin(j*1.68),-.273,.002)],.044,0xb5a285,9,18)
for j in range(5):
 x=.342+.037*j
 sinew([(-x,.34,.032),(-x-.023,.361,.108),(-x-.114,.227,.166),(-x-.133,.095,.191),(-x-.153,-.076-.052*j,.117,.02)],.023,0x984e46,9,16)
rig('skull')
# Narrow nasal bridge and torn cheek arches surrounding an open, irregular maw.
bulb(0,.082,-.046,.193,.229,.205,hide,'chitin',28,21,.89,mottle)
bulb(0,-.023,.141,.126,.143,.106,0x3c1116,'mouth',24,14)
bulb(0,.185,.105,.109,.163,.114,0x8f7f75,'bone',24,18,.95,mottle)
for i in sides:
 # Twin tapered crests follow the temples and fork outward.
 for j in range(3):
  x=.037+.048*j
  horn=[(i*x,.094,.19-.024*j,.36),(i*(x+.013),.181,.148-.024*j,1.12),(i*(x+.043),.305,.023-.028*j,.73),(i*(x+.093),.407-.041*j,-.115,.41),(i*(x+.181),.451-.043*j+.025*i,-.311,.001)]
  thorn(horn,.052,0x716463,11,17)
  sinew([(x+.026*i,y,z+.022*w,w*.67) for x,y,z,w in horn],.02,hide,7,17)
 for j in range(3):
  thorn([(i*.113,.011,.136),(i*.175,.055,.117,1.39),(i*.231,.098,-.036,.78),(i*(.274+j*.084),.201+j*.083,-.141-.05*j,.001)],.042,0x9b8280)
 # orbital ridge and a deep set of luminous pits
 sinew([(i*.003,.115,.221),(i*.071,.124,.203),(i*.143,.173,.155),(i*.195,.24,.033,.02)],.033,0x977675,9,15)
 for j in range(2):
  x=i*(.083+.043*j)
  bulb(x,.107+.022*j,.192-.029*j,.047,.03,.03,0x3f2728,'mouth',12,7)
  bulb(x,.111+.021*j,.212-.03*j,.024-.007*j,.018,.016,0x291b1a,'plain',14,10)
  bulb(x,.112+.021*j,.226-.03*j,.013-.003*j,.009,.005,0xe98451,'lumen',11,8)
  bulb(x+.003*i,.111+.021*j,.231-.03*j,.003,.008,.003,0x271417,'plain',9,7)
  bulb(x-.004,.115+.021*j,.231-.03*j,.003,.003,.002,0xf6f8ec,'lumen',7,5)
 for j in range(4):
  sinew([(i*.167,.065-.03*j,.021),(i*.154,.026-.031*j,.139),(i*.119,-.03-.035*j,.206),(i*(.104+.026*j),-.208-.035*j,.28,.006)],.027,[hide,hoof,hide,flesh][j],10,15)
 for j in range(3):
  thorn([(i*.167,.057,.062),(i*.153,-.032,.172),(i*(.111+.047*j),-.123,.251),(i*(.128+.047*j),-.209-.054*sin(j*4+i),.296,.002)],.025,0x8f7c6c)
 # Upper gum, splintered teeth and doubled canines
 sinew([(0,.099,.224),(i*.052,.086,.241),(i*.1,.049,.219),(i*.118,-.031,.21)],.026,blood,10,14)
 for j in range(9):
  a=j*.167+.068
  x=i*.109*sin(a);y=.103*cos(a)-.011;z=.242-.032*sin(a)
  thorn([(x,y,z),(x*1.05,y-.023,z+.016,.77),(x*.8,y-.053-.019*sin(j*2.37+i)-.077*(j==6),z+.028,.002)],.009+.006*(j==6),pearl,6,7)
 for j in range(3):
  sinew([(i*.09,.016,.216),(i*(.088+j*.01),-.056,.236),(i*(.08+.018*j),-.162-j*.021,.225,.005)],.004,0xdea198,5,8)
# Lower face surrounded by a folded cheek membrane, barbs and whisker roots.
for i in sides:
 for j in range(4):
  x=.12+.011*j
  sinew([(i*.093,.184,.08),(i*.19,.131,.075),(i*(x+.04),.058,.15),(i*x,-.067,.198),(i*(x+.038),-.174-.022*j,.292+.021*j,.003)],.016,[hoof,hide,hide,flesh][j],8,13)
 for j in range(3):
  x=.11+.015*j
  thorn([(i*x,.15,.204),(i*(x+.046),.205,.144,.9),(i*(x+.13),.31-.046*j,.057,.33),(i*(x+.198),.373-.05*j,-.062,.002)],.024,0x857169,7,10)
 for j in range(5):
  a=j*1.26
  bulb(i*(.084+.017*sin(a)),.045+.018*cos(a),.23,.01,.014,.015,0x6a3232,'chitin',9,6)

# Split uneven frontal bone plates and recessed sockets above the maxilla.
for i in sides:
 thorn([(i*.009,.104,.228,.57),(i*.045,.19,.217,1.09),(i*.078,.269,.142,.86),(i*.092,.36,.043,.41),(i*.133,.396+.044*i,-.076,.003)],.048,0xc5b597,12,20)
 for j in range(4):
  y=.197+.031*j
  z=.241-.021*j
  bulb(i*(.036+.01*j),y,z,.014,.018,.018,0x382025,'mouth',10,7)
  bulb(i*(.036+.01*j),y,z+.016,.007,.011,.006,0xefa64e if (i>0 and j<2) else 0x5c2920,'lumen' if (i>0 and j<2) else 'chitin',9,6)
 for j in range(3):
  x=.098+.017*j
  thorn([(i*x,.042,.205),(i*(x+.038),.051,.246,1.04),(i*(x+.046),-.053,.3,.72),(i*(x+.032),-.156-j*.036,.324,.29),(i*(x-.029),-.19-j*.038,.313,.001)],.019+.003*j,0xe2c998,9,16)
 for j in range(6):
  r=j*.013
  sinew([(i*(.097+r),.116,.173),(i*(.128+r),.103,.226),(i*(.16+r),.052,.23),(i*(.184+r),-.059-j*.034,.187,.56),(i*(.142+r),-.138-j*.049+.038*i,.18,.008)],.008,0xb54d40,7,13)
rig('jaw')
cable([(.0,-.073,-.013,.46),(.011,-.056,.037,1.04),(.019,-.054,.11,.82),(-.006,-.074,.16,.63),(-.023,-.106,.202,.36),(-.009,-.161,.218,.03)],.052,0xc34c4a,'mouth',11,16,.021)
for i in sides:
 sinew([(0,-.087,.17),(i*.052,-.091,.156),(i*.1,-.08,.144),(i*.14,-.029,.083)],.024,blood,8,11)
 sinew([(i*.125,.078,-.04),(i*.149,.009,.066),(i*.117,-.08,.145),(i*.044,-.096,.186),(0,-.102,.19)],.041,0xad887d,8,13)
 for j in range(6):
  x=.019+j*.019
  thorn([(i*x,-.098,.19-x*.28),(i*x,-.061,.198-x*.3,.76),(i*x*.88,.014+.038*cos(j*2.4),.156,.003)],.014,pearl,6,6)
thorn([(0,-.09,.188),(0,-.133,.199),(0,-.217,.213,.002)],.024,hoof,6,8)
rig('humerus')
sinew([(0,.041,0,.48),(.08,.001,0,1.17),(.176,-.132,-.009,.76),(.256,-.309,-.024,.55),(.237,-.418,0,.47)],.153,hide,17,15)
for j in range(7):
 a=2*pi*j/7;x=cos(a);z=sin(a)
 sinew([(.023,.054,z*.083,.4),(.117+x*.113,-.079,z*.113),(.211+x*.104,-.248,z*.101,.9),(.242+x*.054,-.412,z*.047,.31)],.034,flesh,8,11)
thorn([(.066,.053,-.016),(.169,.137,.009),(.284,.216,.021,.68),(.456,.383,.016,.001)],.102,0x947e76)
for j in range(6):
 a=j*1.047
 thorn([(.083+.086*sin(a),-.057,.082*cos(a)),(.185+.075*sin(a),.082,.089*cos(a),1.14),(.284+.054*sin(a),.168,.084*cos(a),.65),(.36+.052*sin(a),.28+.034*sin(3*a+.9),.04*cos(a),.001)],.028,0x897570,8,11)
for j in range(3):
 thorn([(.25,-.319,.039),(.332,-.239+j*.057,.043),(.443,-.116+j*.087,-.065,.001)],.044,hide)
bulb(.235,-.409,0,.093,.127,.11,0x9f8478,'bone',12,7)
rig('forearm')
for j in range(6):
 x=cos(j*pi/3);z=sin(j*pi/3)
 sinew([(.023*x,.032,0),(.032+.077*x,-.093,.058+.088*z,1.5),(.07*x,-.283,.162+.078*z),(.054*x,-.365,.2+.048*z,.68)],.046,0xb28b8b,8,10)
bulb(.007,-.386,.217,.133,.125,.106,0xcaa1a4,'chitin',14,9,.91,mottle)
for j in range(4):
 x=-.109+.074*j
 y=-.642-.115*sin(j*1.02)
 sinew([(x*.68,-.333,.22),(x,-.422,.269),(x*1.37,-.473,.298,.74)],.049,flesh,8,8)
 thorn([(x*1.31,-.466,.298),(x*1.64,-.543,.313),(x*1.68,y,.381,.55),(x*1.26,y-.039,.524,.001)],.039,0x897671,9,12)
thorn([(-.044,-.367,.217),(-.145,-.421,.318),(-.182,-.461,.463,.6),(-.139,-.53,.535,.001)],.045)
for j in range(6):
 x=-.071+j*.029
 sinew([(x*.24,-.04,.06),(x,-.163,.225),(x,-.335,.304),(x*1.34,-.452,.295,.002)],.013,hide,7,9)
# Split carpal crest and barbed ulnar ridge
for j in range(4):
 h=-.066-.057*j
 thorn([(.021,h,.055),(.118,h-.012,.091),(.179,h+.076,.067,.6),(.214,h+.197-.024*j,-.035,.001)],.034,0x715e57,8,9)
for j in range(4):
 x=.099-.063*j
 sinew([(x,-.056,.008),(x+.032,-.13,.138),(x+.016,-.213,.194),(x,-.348,.313,.002)],.019,0x917773,8,10)

rig('haunch')
sinew([(0,0,0,.47),(.091,-.108,.044),( .121,-.21,.1,.78),(.156,-.303,.149,.55)],.158,flesh,13,16)
for j in range(7):
 u=j*pi*2/7;x=cos(u);z=sin(u)
 sinew([(.013*x,.021,.026*z),(.071+x*.133,-.098,.04+.129*z),(.132+x*.099,-.225,.091+z*.108,.85),(.156+.061*x,-.329,.149+.066*z,.19)],.031,hide,6,9)
bulb(.15,-.327,.167,.088,.11,.109,hoof,'bone',14,8)
rig('hock')
sinew([(0,0,0),(.029,-.142,-.139),(.051,-.289,-.264,.69),(.045,-.386,-.122,.58),(.046,-.474,-.046,.54)],.101,hide,12,14)
for i in sides:
 thorn([(.044*i,0,0),(.064*i,-.129,-.112),(.061*i,-.274,-.228,.6),(.03*i,-.416,-.077,.02)],.027,0xb19984)
for j in range(3):
 x=.047+.071*(j-1)
 thorn([(.052,-.401,-.085),(x,-.448,.005),(x*1.29,-.452,.13,.59),(x*1.42,-.49,.186,.01)],.046,0xa98e76)
rig('mantle')
# Curved lateral laminae, individually profiled, on runner variant.
for j in range(5):
 h=.25-.05*j
 q=.985-.008*j*j
 sinew([(.233,h,-.085),(.373,h+.131,-.074),(.568,h+.182,.034,.66),(q-.125,h+.151-.031*j,.172,.096)],.071,hide,10,17)
 thorn([(.22,h,-.067),(.374,h+.103,-.035),(.558,h+.188,.076,.79),(q-.219,h+.263-.021*j,.188,.49),(q,h+.386-.035*j,.344,.001)],.043,0x99877a,10,17)
 for k in range(3):
  a=.498+k*.067
  thorn([(a,h+.148,.043),(a+.045,h+.229,.068,.66),(a+.074,h+.376-.04*j,.109,.002)],.021,hide,6,7)

rig('diadem')
# Curved bony scythe with an inner serrated edge.
plan=[(.271,.31,-.197,.76),(.622,.58,-.139,1),(.976,.684,.041,.98),(1.108,.464,.184,.8),(.984,.113,.379,.53),(.718,-.146,.574,.36),(.368,-.213,.622,.001)]
sinew(plan,.115,0xa78b86,16,32)
for j in range(8):
 a=j*pi/4
 thorn([(x+.078*w*sin(a),y+.064*w*cos(a),z+.085*w*cos(a),w) for x,y,z,w in plan],.029,0xa99188,7,31)
curve=CubicSpline(np.arange(len(plan)),plan,bc_type='natural')
for i in sides:
 for u in np.linspace(1.4,5.1,11):
  x,y,z,w=curve(u);a=(u-1.43)*.92
  thorn([(x,y,z),(x+i*.096*sin(a),y+i*.112*cos(a),z+.04,.66),(x+i*.195*sin(a),y+i*.191*cos(a),z+.118,.01)],w*.044,pearl,7,7)
print({k:(len(v),len(t)) for k,(v,t) in parts.items()})


import ctypes
lib=ctypes.CDLL('./occ.so');bake=lib.bake
buf={}
for name,(v,t) in parts.items():
 a=np.asarray(v,dtype=np.float32);tri=np.array(t,dtype=np.int32)
 z=np.ascontiguousarray(a[:,:3]);n=np.ascontiguousarray(a[:,3:6]);factor=np.ones(len(a),np.float32)
 mid=(z.min(axis=0)+z.max(axis=0))/2
 bake(len(a),len(tri),*[ctypes.c_void_p(x.ctypes.data) for x in (z,n,tri,factor,mid)],ctypes.c_float(np.max(np.ptp(z,axis=0))))
 # Estimate curvature on the uncompressed geometry. Burnish exposed edges.
 if name in ('sleeves','helmet','torso','inductor'):
  cv=np.zeros(len(a));counts=np.zeros(len(a))
  for i in range(3):
   x=tri[:,i]; y=tri[:,(i+1)%3]; ab=z[x]-z[y]
   ds=np.maximum(.001,np.sum(ab**2,axis=1)**.5)
   e=np.maximum(0,np.sum(ab*(n[x]-n[y]),axis=1)/ds)
   np.add.at(cv,x,e);np.add.at(counts,x,1)
  wear=np.clip(cv/np.maximum(counts,1)-.073,0,.77)*np.clip(factor-.37,0,1)
  wear*=np.clip(.25+np.sin(z[:,0]*291+z[:,1]*857)*.45+np.cos(z[:,2]*515)*.34,.04,1)
  wear*=np.isin(a[:,11],[texs.index('scuffed'),texs.index('plating')])
  a[:,8:11]=a[:,8:11]*(1-wear[:,None])+np.array([230,212,184])*wear[:,None]
 factor[a[:,11]==texs.index('lumen')]=1.
 assert len(a)<65535
 assert np.isfinite(a).all() and np.max(np.abs(a[:,:3]))<2 and np.max(np.abs(a[:,6:8]))<8
 data=np.empty(len(a),np.dtype([('pos','<i2',3),('uv','<i2',2),('n','i1',3),('rgb','u1',3),('tex','u1'),('ao','u1')]))
 data['pos']=np.round(z*16000);data['uv']=np.round(a[:,6:8]*4096);data['n']=np.round(n*127);data['rgb']=a[:,8:11];data['tex']=a[:,11];data['ao']=np.round(factor*255)
 blob=struct.pack('<II',len(a),len(tri))+data.tobytes()+tri.astype('<u2').tobytes()
 buf[name]=base64.b64encode(blob).decode()
Path('../assets/anatomy.js').write_text('// F07 character mesh buffers. Local coordinates, UVs, normals, base pigment, material, visibility and triangle indices.\nconst characterLibrary='+json.dumps({'textures':texs,'meshes':buf},separators=(',',':'))+';\n')

