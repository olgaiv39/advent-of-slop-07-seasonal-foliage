"""Arrange actual production captures for the three landscape releases."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

COLUMNS = [('phase35', '3.5 / Artistic reference'), ('phase40', '4 / DEM reconstruction'),
           ('phase41', '4.1 / Refined geography')]
GROUPS = {
    'openings': [('opening.jpg', 'Desktop opening'), ('mobile.jpg', 'Mobile opening'),
                 ('social.png', 'Social composition')],
    'seasons': [('spring.jpg', 'Spring'), ('summer.jpg', 'Summer'), ('autumn.jpg', 'Autumn'),
                ('winter.jpg', 'Winter')],
    'lenses-exports': [('foreground.jpg', 'Spring foreground detail'), ('botany.jpg', 'Field Lens'), ('lens-art.jpg', 'Geographic Lens / art'),
                       ('lens-profile.jpg', 'Geographic Lens / profile'), ('postcard.png', 'Postcard')],
}


def create_sheets(root):
    for group, rows in GROUPS.items():
        sheet = Image.new('RGB', (1320, 40+304*len(rows)), '#f1ecdf')
        text = ImageDraw.Draw(sheet)
        for column, (key, title) in enumerate(COLUMNS):
            x = 440*column
            text.text((x+10, 14), title, fill='#29382d')
            for index, (file, label) in enumerate(rows):
                y = 40+304*index
                text.text((x+10,y), label, fill='#29382d')
                src = root/key/file
                if src.exists():
                    with Image.open(src) as capture:
                        image = ImageOps.contain(capture.convert('RGB'), (430,278))
                    sheet.paste(image,(x+(440-image.width)//2,y+18))
                else:
                    if key != 'phase35' or not file.startswith('lens-'):
                        raise FileNotFoundError(src)
                    text.text((x+10,y+65), 'Introduced in Phase 4', fill='#536352')
        sheet.save(root/(group+'.jpg'), quality=89, optimize=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('capture_dir', type=Path)
    create_sheets(parser.parse_args().capture_dir)
