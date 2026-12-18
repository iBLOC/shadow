import 'dart:math' as math;

import 'package:flutter/widgets.dart';

/// ShadowMark —— 蚀（日月相蚀）logo 的应用内标记（移动端）。
///
/// ## 几何与桌面端**逐字同源**
///
/// 下面两条 path 的 `d` 串抄的是
/// `shadow-desktop/src/components/brand/ShadowMark.tsx`（它由仓根
/// `brand/geom.mjs` 生成）；Android 启动底图那份 vector（`shadow_launch_mark.xml`）
/// 也是这两串。⇒ ⇒ 一份几何、三处同字，判据钉着逐字相等。
///
/// ## 两笔的颜色角色（与桌面端 `index.css` 的 `.shadow-mark` 同口径）
///
/// 「影子本身没有颜色」⇒ ⇒ 影是中性墨色，只有「光」吃主题色槽位。
/// · 亮底：日亮月暗 —— 前面的月盘是墨色，后面那道月牙吃主题色；
/// · 暗底：月亮日暗 —— 前面的月盘亮起来（吃主题色），后面退成暗影（墨色）。
///
/// 颜色由调用方递进来（[ShadowMark.moon] / [ShadowMark.crescent]）——
/// 这里不认识主题，只负责画。
class ShadowMark extends StatelessWidget {
  const ShadowMark({
    super.key,
    this.size = 24,
    required this.moon,
    required this.crescent,
  });

  /// 边长（逻辑像素）。
  final double size;

  /// 月盘那一笔的颜色（在前的月，圆满）。
  final Color moon;

  /// 月牙那一笔的颜色（在后的日，被遮盖只剩一道）。
  final Color crescent;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: CustomPaint(
        size: Size.square(size),
        painter: _ShadowMarkPainter(moon: moon, crescent: crescent),
      ),
    );
  }
}

/// 「月盘」那一笔 —— 与桌面端 `ShadowMark.tsx` 的 `data-part="front"` 逐字同一串。
const String kShadowMarkMoonPath =
    'M 83 256 A 150 150 0 1 1 383 256 A 150 150 0 1 1 83 256 Z';

/// 「月牙」那一笔 —— 与桌面端 `data-part="back"` 逐字同一串。
const String kShadowMarkCrescentPath =
    'M 256 107.77 A 150 150 0 1 1 256 404.23 A 150 150 0 0 0 256 107.77 Z';

/// logo 画布的边长（`viewBox="0 0 512 512"`）。
const double kShadowMarkViewBox = 512;

final Path _moonPath = flutterPathFromSvg(kShadowMarkMoonPath);
final Path _crescentPath = flutterPathFromSvg(kShadowMarkCrescentPath);

class _ShadowMarkPainter extends CustomPainter {
  const _ShadowMarkPainter({required this.moon, required this.crescent});

  final Color moon;
  final Color crescent;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(
      size.width / kShadowMarkViewBox,
      size.height / kShadowMarkViewBox,
    );
    canvas.drawPath(_moonPath, Paint()..isAntiAlias = true..color = moon);
    canvas.drawPath(
      _crescentPath,
      Paint()..isAntiAlias = true..color = crescent,
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_ShadowMarkPainter oldDelegate) =>
      oldDelegate.moon != moon || oldDelegate.crescent != crescent;
}

/// 把 SVG 的 `d` 串翻成 Flutter 的 [Path]。
///
/// 只认 logo 用到的三种指令：`M x y`／`A rx ry 旋转 大弧 顺逆 x y`／`Z`
/// ⇒ ⇒ 别的指令直接抛 —— 这里**不是一个 SVG 解析器**，是一份**逐字同源**的
/// 几何搬运（两串常量 ⇒ ⇒ 三端画出来不可能走样）。
///
/// 圆弧那一步按 SVG 规范 F.6.5（「端点参数化 → 圆心参数化」）换算，
/// 所以 Flutter 的 [Path.arcTo] 画出来的就是浏览器画的那一段。
Path flutterPathFromSvg(String d) {
  final path = Path();
  final tokens = d
      .split(RegExp(r'[\s,]+'))
      .where((t) => t.isNotEmpty)
      .toList();
  var x = 0.0;
  var y = 0.0;
  var startX = 0.0;
  var startY = 0.0;
  var i = 0;
  while (i < tokens.length) {
    final cmd = tokens[i++];
    switch (cmd) {
      case 'M':
        x = double.parse(tokens[i++]);
        y = double.parse(tokens[i++]);
        startX = x;
        startY = y;
        path.moveTo(x, y);
      case 'A':
        final rx = double.parse(tokens[i++]);
        final ry = double.parse(tokens[i++]);
        final rotationDeg = double.parse(tokens[i++]);
        final largeArc = _flag(tokens[i++], d);
        final sweep = _flag(tokens[i++], d);
        final endX = double.parse(tokens[i++]);
        final endY = double.parse(tokens[i++]);
        final arc = _arcToCenter(
          x1: x,
          y1: y,
          rx: rx,
          ry: ry,
          rotationDeg: rotationDeg,
          largeArc: largeArc,
          sweep: sweep,
          x2: endX,
          y2: endY,
        );
        path.arcTo(
          Rect.fromCenter(
            center: arc.center,
            width: 2 * arc.rx,
            height: 2 * arc.ry,
          ),
          arc.startAngle,
          arc.sweepAngle,
          false,
        );
        x = endX;
        y = endY;
      case 'Z':
        path.close();
        x = startX;
        y = startY;
      default:
        throw FormatException('SVG path 只认 M / A / Z：', d);
    }
  }
  return path;
}

bool _flag(String token, String d) {
  if (token == '1') return true;
  if (token == '0') return false;
  throw FormatException('SVG 圆弧的开关位只认 0 / 1：', d);
}

/// SVG F.6.5：由「端点 ＋ 半径 ＋ 两个开关」算出圆心、起止角。
///
/// 返回 `(圆心, 实际用的两轴半径, 起始角, 扫过角)`，角度与 Flutter 同一个口径
/// —— 从 x 轴正向起量、**顺时针为正**（屏幕坐标 y 朝下，与 SVG 一致）。
({Offset center, double rx, double ry, double startAngle, double sweepAngle})
_arcToCenter({
  required double x1,
  required double y1,
  required double rx,
  required double ry,
  required double rotationDeg,
  required bool largeArc,
  required bool sweep,
  required double x2,
  required double y2,
}) {
  final rotation = rotationDeg * math.pi / 180;
  final cosR = math.cos(rotation);
  final sinR = math.sin(rotation);

  // F.6.5.1：把端点搬到「圆弧不旋转」的坐标系里。
  final dx2 = (x1 - x2) / 2;
  final dy2 = (y1 - y2) / 2;
  final x1p = cosR * dx2 + sinR * dy2;
  final y1p = -sinR * dx2 + cosR * dy2;

  // F.6.6：半径太小就放大到刚好够（等比）。
  var rx_ = rx.abs();
  var ry_ = ry.abs();
  final lambda = x1p * x1p / (rx_ * rx_) + y1p * y1p / (ry_ * ry_);
  if (lambda > 1) {
    final scale = math.sqrt(lambda);
    rx_ *= scale;
    ry_ *= scale;
  }

  // F.6.5.2：圆心（两个候选里由两个开关挑一个）。
  final numerator = rx_ * rx_ * ry_ * ry_ -
      rx_ * rx_ * y1p * y1p -
      ry_ * ry_ * x1p * x1p;
  final denominator = rx_ * rx_ * y1p * y1p + ry_ * ry_ * x1p * x1p;
  final coefficient =
      math.sqrt(math.max(0, numerator / denominator)) * (largeArc == sweep ? -1 : 1);
  final cxp = coefficient * rx_ * y1p / ry_;
  final cyp = -coefficient * ry_ * x1p / rx_;
  final cx = cosR * cxp - sinR * cyp + (x1 + x2) / 2;
  final cy = sinR * cxp + cosR * cyp + (y1 + y2) / 2;

  // F.6.5.3／F.6.5.4：起止角（两个向量之间的有符号夹角）。
  final ux = (x1p - cxp) / rx_;
  final uy = (y1p - cyp) / ry_;
  final vx = (-x1p - cxp) / rx_;
  final vy = (-y1p - cyp) / ry_;
  final startAngle = _signedAngle(1, 0, ux, uy);
  var sweepAngle = _signedAngle(ux, uy, vx, vy);
  if (!sweep && sweepAngle > 0) {
    sweepAngle -= 2 * math.pi;
  } else if (sweep && sweepAngle < 0) {
    sweepAngle += 2 * math.pi;
  }
  return (
    center: Offset(cx, cy),
    rx: rx_,
    ry: ry_,
    startAngle: startAngle,
    sweepAngle: sweepAngle,
  );
}

/// 向量 u 转到 v 的有符号夹角（顺时针为正）—— SVG F.6.5 的那个 `angle`。
double _signedAngle(double ux, double uy, double vx, double vy) {
  final dot = ux * vx + uy * vy;
  final len = math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
  final cosine = (dot / len).clamp(-1.0, 1.0);
  final sign = ux * vy - uy * vx < 0 ? -1.0 : 1.0;
  return sign * math.acos(cosine);
}
