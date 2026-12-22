from PIL import Image
import glob,os,shutil,sys
O='/home/claude/pocket-arcade/games/no-diving/rooms/'
for f in glob.glob('/home/claude/pools/out/*.ppm'):
    n=os.path.basename(f)[:-4]; Image.open(f).save(O+n+'.webp',quality=93 if n[-1]!='D' else 88,method=5)
for f in glob.glob('/home/claude/pools/out/*.json')+glob.glob('/home/claude/pools/out/*.bin'): shutil.copy(f,O)
print(sum(os.path.getsize(p) for p in glob.glob(O+'*'))//1024,'KB')
