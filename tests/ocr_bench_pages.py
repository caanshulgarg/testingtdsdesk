"""Synthetic test pages (no real client data): printed GST invoice, the same as a rotated phone photo, a scanned bank
statement, and a Hindi/English bank notice. Writes <name>.png + <name>.txt (ground truth, one line per text line)."""
import random, sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
import numpy as np
random.seed(7); np.random.seed(7)
OUT = sys.argv[1]
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"; BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"; DEVA = "/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf"
W, H = 1240, 1754  # A4 at 150 dpi

def page(lines, name):
    im = Image.new("RGB", (W, H), "white"); d = ImageDraw.Draw(im); truth = []
    for x, y, text, font, size in lines:
        f = ImageFont.truetype(font, size); d.text((x, y), text, fill=(20, 20, 20), font=f); truth.append(text)
    return im, truth

inv = [(80, 60, "SHREE GANESH TRADERS", BOLD, 40), (80, 115, "Plot 14, MIDC Bhosari, Pune 411026", SANS, 22),
       (80, 150, "GSTIN: 27AAPFS1234K1Z5   PAN: AAPFS1234K", SANS, 22), (80, 210, "TAX INVOICE", BOLD, 30),
       (80, 270, "Invoice No: SGT/24-25/0187", SANS, 24), (760, 270, "Date: 14/08/2024", SANS, 24),
       (80, 310, "Bill To: Kaveri Foods Private Limited", SANS, 24), (80, 345, "GSTIN: 27AACCK5678M1Z2", SANS, 24),
       (80, 420, "Sr  Description              HSN      Qty   Rate      Amount", MONO, 22)]
items = [("Stainless steel bolts M8", "7318", 500, 12.50), ("Hex nuts M8", "7318", 500, 4.20), ("Flat washers 8mm", "7318", 1000, 1.10),
         ("Industrial adhesive 1kg", "3506", 12, 640.00)]
y, sub = 460, 0.0
for i, (desc, hsn, q, r) in enumerate(items, 1):
    amt = q * r; sub += amt
    inv.append((80, y, f"{i:<3} {desc:<24} {hsn:<8} {q:<5} {r:<9.2f} {amt:>10,.2f}", MONO, 22)); y += 40
cg = round(sub * 0.09, 2)
inv += [(640, y + 40, f"Taxable Value   {sub:>12,.2f}", MONO, 22), (640, y + 80, f"CGST @ 9%       {cg:>12,.2f}", MONO, 22),
        (640, y + 120, f"SGST @ 9%       {cg:>12,.2f}", MONO, 22), (640, y + 170, f"Grand Total     {sub + 2 * cg:>12,.2f}", MONO, 24),
        (80, y + 260, "Bank: HDFC Bank, A/c 50200012345678, IFSC HDFC0001234", SANS, 22), (80, y + 300, "Authorised Signatory", SANS, 22)]
im, truth = page(inv, "invoice")
im.save(os.path.join(OUT, "invoice_print.png")); open(os.path.join(OUT, "invoice_print.txt"), "w").write("\n".join(truth) + "\n")

# phone photo: 7 degree tilt, perspective-ish shear, uneven light, blur, noise, JPEG
ph = im.rotate(7, resample=Image.BICUBIC, expand=True, fillcolor=(90, 80, 70))
ph = ph.transform(ph.size, Image.AFFINE, (1, 0.03, -20, 0.02, 1, -10), resample=Image.BICUBIC, fillcolor=(90, 80, 70))
a = np.asarray(ph).astype(np.float32); hh, ww = a.shape[:2]
grad = np.linspace(1.0, 0.62, ww)[None, :, None] * np.linspace(0.95, 0.8, hh)[:, None, None]
a = a * grad * np.array([1.0, 0.96, 0.88]) + np.random.normal(0, 9, a.shape)
ph = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)).resize((ww * 3 // 4, hh * 3 // 4))
ph.save(os.path.join(OUT, "invoice_photo.jpg"), quality=60); open(os.path.join(OUT, "invoice_photo.txt"), "w").write("\n".join(truth) + "\n")

# scanned bank statement: 300->150 dpi, slight skew, grey noise, speckles
bs = [(80, 60, "STATE BANK OF INDIA", BOLD, 34), (80, 110, "Account Statement  A/c No: 00000031234567890", SANS, 22),
      (80, 145, "Period: 01/04/2024 to 30/04/2024", SANS, 22),
      (60, 210, "Date        Narration                          Debit       Credit      Balance", MONO, 19)]
bal, y = 152340.55, 250
nar = ["NEFT-HDFC0001234-SHREE GANESH TRADERS", "UPI/412345678901/KAVERI FOODS", "ATM WDL SBI PUNE CAMP", "SALARY APR 2024 ACME LTD",
       "CHQ 000187 CLG RAJ STEEL", "IMPS/P2A/409912/GST PAYMENT", "INT.PD 01-04 TO 30-04", "ACH D- LIC OF INDIA PREMIUM",
       "POS 4591XXXX1234 DMART", "RTGS UTIBR52024043000123 ORBIT", "UPI/498877665544/ZOMATO", "NEFT-ICIC0000456-TDS REFUND"]
for i, n in enumerate(nar):
    amt = round(random.uniform(150, 90000), 2); cr = i % 3 == 1
    bal = bal + amt if cr else bal - amt
    bs.append((60, y, f"{i + 2:02d}/04/2024  {n[:34]:<34} {'' if cr else f'{amt:,.2f}':>10}  {f'{amt:,.2f}' if cr else '':>10}  {bal:>12,.2f}", MONO, 19)); y += 36
im2, t2 = page(bs, "bank")
sc = im2.convert("L").rotate(-1.2, resample=Image.BICUBIC, fillcolor=255)
a = np.asarray(sc).astype(np.float32) * 0.93 + 8 + np.random.normal(0, 14, (H, W))
sp = np.random.rand(H, W); a[sp < 0.002] = 0
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "bank_scan.png"))
open(os.path.join(OUT, "bank_scan.txt"), "w").write("\n".join(t2) + "\n")

# Hindi (Devanagari) notice with English figures, as printed
hi = [(80, 60, "भारतीय स्टेट बैंक", DEVA, 40), (80, 130, "खाता विवरण सूचना", DEVA, 32), (80, 200, "प्रिय ग्राहक, आपके खाते में जमा राशि", DEVA, 28),
      (80, 250, "दिनांक 15/08/2024 को 25,000.00 रुपये जमा किए गए", DEVA, 28), (80, 300, "शाखा: पुणे कैंप, महाराष्ट्र", DEVA, 28),
      (80, 350, "कृपया अपना पैन कार्ड अद्यतन करें", DEVA, 28), (80, 400, "कुल शेष राशि: 1,48,750.50 रुपये", DEVA, 28),
      (80, 450, "धन्यवाद", DEVA, 28)]
im3, t3 = page(hi, "hindi")
im3 = im3.crop((0, 0, W, 560))
a = np.asarray(im3).astype(np.float32) + np.random.normal(0, 8, np.asarray(im3).shape)
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "hindi_notice.png"))
open(os.path.join(OUT, "hindi_notice.txt"), "w").write("\n".join(t3) + "\n")
print("ok")
