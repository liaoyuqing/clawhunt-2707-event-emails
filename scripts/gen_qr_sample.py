"""
生成示例签到二维码（虚构票号），用于本地渲染演示。
真实发送时 {{checkin_qr_url}} 指向签到系统按票号生成的图片；
本仓库的 assets/ 只放一张示例图，避免截图出现破图。
"""
import qrcode
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")

os.makedirs(OUT, exist_ok=True)

TICKETS = ["EX-0321-042"]

for ticket in TICKETS:
    qr = qrcode.QRCode(version=3, box_size=8, border=2,
                       error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data("DEMO-CHECKIN:" + ticket)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#111827", back_color="#ffffff")
    path = os.path.join(OUT, "checkin-qr-sample.png")
    img.save(path)
    print(f"qr {ticket} -> assets/checkin-qr-sample.png {os.path.getsize(path)}B")
