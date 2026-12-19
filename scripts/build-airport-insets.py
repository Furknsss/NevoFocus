"""Minimap coastlines for airports not resolved by the 1:110m world raster.
Usage: python scripts/build-airport-insets.py path/to/ne_10m_admin_0_countries.geojson
Requires Pillow and Shapely; main browser build does not need either.
"""
import json, sys
from pathlib import Path
from PIL import Image
from shapely.geometry import shape, box
from shapely.strtree import STRtree

root = Path(__file__).resolve().parents[1]
air = root / 'public/study-partner'
world = Image.open(air / 'world-v2.webp').convert('RGB')
features = json.loads(Path(sys.argv[1]).read_text())['features']
polys = []
def polygon_parts(g):
    if g.geom_type == 'Polygon':
        yield g
    elif g.geom_type in ('MultiPolygon','GeometryCollection'):
        for p in g.geoms:
            yield from polygon_parts(p)
for feature in features:
    if not feature['geometry']:
        continue
    polys.extend(p if p.is_valid else p.buffer(0) for p in polygon_parts(shape(feature['geometry'])))
index = STRtree(polys)
result = {}
for code, _, _, _, lat, lon in json.loads((air / 'airports.json').read_text()):
    pix = (int((lon + 180)/360*world.width), int((90-lat)/180*world.height))
    def ocean(rgb): return sum(abs(a-b) for a,b in zip(rgb,(24,61,114))) < 39
    if not ocean(world.getpixel(pix)) or sum(ocean(rgb) for rgb in world.crop((pix[0]-3,pix[1]-3,pix[0]+4,pix[1]+4)).getdata()) < 39:
        continue
    for radius in (.38,.8):
        extent = box(lon-radius,lat-radius*.68,lon+radius,lat+radius*.68)
        def ringpath(ring):
            pts = [(round((x-lon)*50/radius+50,1), round((lat-y)*50/radius+34,1)) for x,y in ring.coords]
            return 'M'+'L'.join(f'{x:g},{y:g}' for x,y in pts[:-1])+'Z'
        paths = [ringpath(p.exterior) for i in index.query(extent)
            for p in polygon_parts(polys[i].intersection(extent).simplify(radius/65))
            if p.area > .000007]
        if paths:
            result[code]=''.join(paths)
            break
target = root / 'src/components/study-partner/airportInsets.json'
target.write_text(json.dumps(result, separators=(',',':'))+'\n')
print(f'{len(result)} coastline insets saved ({target.stat().st_size:,} bytes)')
