export const launcherDependency = "url_launcher: ^6.3.3";
export const launcherImport =
  "import 'package:url_launcher/url_launcher.dart';";
export const linkGesturesImport = "import 'package:flutter/gestures.dart';";

export const flutterLinksHelper = `class FigmaLinkedText extends StatefulWidget {
  const FigmaLinkedText({super.key, required this.urls, required this.builder});

  final List<String> urls;
  final Widget Function(TapGestureRecognizer Function(String)) builder;

  @override
  State<FigmaLinkedText> createState() => _FigmaLinkedTextState();
}

class _FigmaLinkedTextState extends State<FigmaLinkedText> {
  final _recognizers = <String, TapGestureRecognizer>{};

  @override
  void didUpdateWidget(FigmaLinkedText oldWidget) {
    super.didUpdateWidget(oldWidget);
    for (final url in oldWidget.urls.toSet().difference(widget.urls.toSet())) {
      _recognizers.remove(url)?.dispose();
    }
  }

  @override
  Widget build(BuildContext context) => widget.builder((url) {
    return _recognizers.putIfAbsent(url, () => TapGestureRecognizer()
      ..onTap = () async { await launchUrl(Uri.parse(url)); });
  });

  @override
  void dispose() {
    for (final recognizer in _recognizers.values) {
      recognizer.dispose();
    }
    super.dispose();
  }
}`;
