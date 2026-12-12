import 'package:material_ui/material_ui.dart';
import 'package:kitchenowl/models/item.dart';
import 'package:kitchenowl/models/household.dart';
import 'package:kitchenowl/services/api/api_service.dart';

/// Browse the household's own catalog without typing.
class ManzilCatalogSheet extends StatefulWidget {
  final Household household;
  final Set<int> existingIds;
  final Future<void> Function(Item) onAdd;
  const ManzilCatalogSheet({super.key, required this.household,
    required this.existingIds, required this.onAdd});

  @override
  State<ManzilCatalogSheet> createState() => _ManzilCatalogSheetState();
}

class _ManzilCatalogSheetState extends State<ManzilCatalogSheet> {
  late Future<List<Item>?> _items;
  late Set<int> _selected;
  bool _busy = false;
  String? _category;

  @override
  void initState() {
    super.initState();
    _selected = {...widget.existingIds};
    _items = ApiService.getInstance().getAllItems(widget.household);
  }

  IconData _categoryIcon(Item item) {
    final name = item.category?.name ?? '';
    if (name.contains('الخضار') || name.contains('vegetables')) return Icons.eco;
    if (name.contains('الألبان') || name.contains('Dairy')) return Icons.egg_alt;
    if (name.contains('اللحوم') || name.contains('Meat')) return Icons.restaurant;
    if (name.contains('الأسماك') || name.contains('Seafood')) return Icons.set_meal;
    if (name.contains('التنظيف') || name.contains('Cleaning')) return Icons.cleaning_services;
    if (name.contains('الأطفال') || name.contains('Baby')) return Icons.child_care;
    if (name.contains('المشروبات') || name.contains('Drinks')) return Icons.local_drink;
    if (name.contains('المخبوزات') || name.contains('Baked')) return Icons.bakery_dining;
    if (name.contains('المجمدات') || name.contains('Freezer')) return Icons.ac_unit;
    return Icons.shopping_basket;
  }

  @override
  Widget build(BuildContext context) {
    final ar = Localizations.localeOf(context).languageCode == 'ar';
    return SafeArea(
      child: SizedBox(height: MediaQuery.sizeOf(context).height * .78,
        child: FutureBuilder<List<Item>?>(
          future: _items,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError || snapshot.data == null) {
              return Center(child: TextButton(
                onPressed: () => setState(() {
                  _items = ApiService.getInstance().getAllItems(widget.household);
                }),
                child: Text(ar ? 'تعذر تحميل الدليل. إعادة المحاولة' : 'Catalog unavailable. Retry'),
              ));
            }
            final items = snapshot.data!.where((i) => i.id != null).toList()
              ..sort((a,b) => a.name.compareTo(b.name));
            String group(Item i) => i.category?.name ?? (ar ? 'غير مصنف' : 'Uncategorized');
            final groups = items.map(group).toSet().toList()..sort();
            final visible = items.where((i) => _category == null || group(i) == _category).toList();
            return Column(children: [
              Padding(padding: const EdgeInsets.all(16), child: Text(
                ar ? 'اختر احتياجات المنزل' : 'Choose household essentials',
                style: Theme.of(context).textTheme.titleLarge)),
              SizedBox(height: 52, child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  Padding(padding: const EdgeInsets.all(4), child: ChoiceChip(
                    label: Text(ar ? 'الكل' : 'All'), selected: _category == null,
                    onSelected: (_) => setState(() => _category = null))),
                  for (final g in groups)
                    Padding(padding: const EdgeInsets.all(4), child: ChoiceChip(
                      label: Text(g), selected: _category == g,
                      onSelected: (_) => setState(() => _category = g))),
                ],
              )),
              Expanded(child: GridView.builder(
                padding: const EdgeInsets.all(12),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                  maxCrossAxisExtent: 160, mainAxisExtent: 100,
                  crossAxisSpacing: 8, mainAxisSpacing: 8),
                itemCount: visible.length,
                itemBuilder: (context, index) {
                  final item = visible[index];
                  final selected = _selected.contains(item.id);
                  return OutlinedButton(
                    onPressed: _busy || selected ? null : () async {
                      setState(() => _busy = true);
                      try {
                        await widget.onAdd(item);
                        if (mounted) setState(() => _selected.add(item.id!));
                      } catch (_) {
                        if (mounted) ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(ar ? 'تعذرت الإضافة' : 'Unable to add')));
                      } finally {
                        if (mounted) setState(() => _busy = false);
                      }
                    },
                    child: Column(mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(selected ? Icons.check_circle : _categoryIcon(item)),
                        const SizedBox(height: 6),
                        Text(item.name, maxLines: 2, overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center),
                      ]),
                  );
                },
              )),
            ]);
          },
        ),
      ),
    );
  }
}
