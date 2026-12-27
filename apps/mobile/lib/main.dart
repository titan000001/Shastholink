import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

/// ShasthoLink (স্বাস্থ্যলিংক) — Flutter Mobile Client Scaffold
/// NOTE: Flutter SDK is not installed in the build environment where this
/// scaffold was authored. Run `flutter pub get && flutter run` locally after
/// installing Flutter 3.x and setting API_BASE_URL (e.g. http://10.0.2.2:4000 for Android emulator).

void main() => runApp(const ShasthoLinkApp());

const String apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:4000',
);

class ShasthoLinkApp extends StatefulWidget {
  const ShasthoLinkApp({super.key});
  @override
  State<ShasthoLinkApp> createState() => _ShasthoLinkAppState();
}

class _ShasthoLinkAppState extends State<ShasthoLinkApp> {
  String lang = 'bn';
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ShasthoLink (স্বাস্থ্যলিংক)',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0369A1),
          secondary: const Color(0xFF0F766E),
        ),
        useMaterial3: true,
      ),
      home: HomeScreen(
        lang: lang,
        onToggleLang: () => setState(() => lang = lang == 'bn' ? 'en' : 'bn'),
      ),
    );
  }
}

class HomeScreen extends StatefulWidget {
  final String lang;
  final VoidCallback onToggleLang;
  const HomeScreen({super.key, required this.lang, required this.onToggleLang});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> doctors = [];
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _loadDoctors();
  }

  Future<void> _loadDoctors() async {
    try {
      final res = await http.get(Uri.parse('$apiBaseUrl/api/v1/doctors'));
      if (res.statusCode == 200) {
        setState(() {
          doctors = jsonDecode(res.body) as List<dynamic>;
          loading = false;
        });
      }
    } catch (_) {
      setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isBn = widget.lang == 'bn';
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0369A1),
        foregroundColor: Colors.white,
        title: Text(isBn ? 'স্বাস্থ্যলিংক' : 'ShasthoLink'),
        actions: [
          TextButton(
            onPressed: widget.onToggleLang,
            child: Text(isBn ? 'EN' : 'বাংলা', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF0369A1), Color(0xFF0F766E)]),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Text(
              isBn ? 'আপনার স্বাস্থ্য, আপনার হাতেই।' : 'Your Health, Connected.',
              style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            isBn ? 'যাচাইকৃত ডাক্তার [ডেমো]' : 'Featured Doctors [DEMO]',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          if (loading)
            const Center(child: CircularProgressIndicator())
          else if (doctors.isEmpty)
            Text(isBn ? 'API সার্ভারের সাথে সংযোগ করুন ($apiBaseUrl)' : 'Connect to API server ($apiBaseUrl)')
          else
            ...doctors.map((d) => Card(
                  child: ListTile(
                    leading: const CircleAvatar(child: Icon(Icons.medical_services)),
                    title: Text(d['full_name']?.toString() ?? ''),
                    subtitle: Text(isBn ? (d['specialty_bn'] ?? '') : (d['specialty_en'] ?? '')),
                    trailing: Text(d['verification_status'] == 'VERIFIED' ? '✓' : '⏳'),
                  ),
                )),
        ],
      ),
    );
  }
}
