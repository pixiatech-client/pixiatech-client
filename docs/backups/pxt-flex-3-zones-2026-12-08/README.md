# Sauvegarde — PXT FLEX, restauration des textes des 3 zones

**Date :** 2026-12-08
**Projet Firebase :** `pixiatech-client`
**Objet :** point de restauration pris **avant** l'ajout des textes manquants des zones HERO / APERÇU / SUR LE TERRAIN de la fiche PXT FLEX (`/product/ecrans-led-interieurs`), repris de PXT DYNAMIC.

## Documents sauvegardés

| Fichier | Collection Firestore | Document |
|---|---|---|
| `site_web_products__ecrans-led-interieurs.json` | `site_web_products` | `ecrans-led-interieurs` |
| `siteWebCms__product__ecrans-led-interieurs.json` | `siteWebCms` | `product__ecrans-led-interieurs` |

Les fichiers sont la sortie exacte de `snap.data()` (Admin SDK), sans transformation : ce sont les valeurs d'origine, à réinjecter telles quelles pour revenir à l'état antérieur.

## Empreintes SHA-256

```
9D3CD8E264B2AAFB38E8356AC390B2E68574B6917DB2EE8DB7809A00D861E0FE  site_web_products__ecrans-led-interieurs.json
60F59495FC5AD24ED775503DDA8811C305F1994849D683FB782D1A3BE0B7A6A3  siteWebCms__product__ecrans-led-interieurs.json
```

## Modifications prévues (après validation de l'audit)

**Produit `site_web_products/ecrans-led-interieurs`** (ajouts uniquement, lecture-modification-écriture) :

- `hero.breadcrumbCategoryFr` = `ÉCRAN LED INTÉRIEUR`
- `hero.breadcrumbCategoryEn` = `INDOOR LED DISPLAY`
- `hero.tags` = `INTÉRIEUR`, `Corporate`, `Salle de contrôle`, `Retail`, `XR / VP`
- `hero.secondaryCta` = `TÉLÉCHARGER LA FICHE TECHNIQUE`
- `hero.specs` = structure 4 indicateurs reprise de DYNAMIC (les valeurs FLEX déjà présentes dans les surcharges `_elements` du CMS s'appliquent au rendu FR)
- `overview.stats` = structure 3 statistiques reprise de DYNAMIC (idem)
- `overview.technologies` = structure 2 technologies reprise de DYNAMIC (idem)
- `fieldwork.title` = `Installations & Réalisations`

**Page CMS `siteWebCms/product__ecrans-led-interieurs`** :

- `sections.hero.subtitle` = « L’innovation lumineuse au service de vos espaces et de votre communication visuelle »
- `sections.hero._i18n.subtitle.fr.value` / `sourceText` = même texte, `status = source`, `updatedAt` mis à jour

Aucune photo, vidéo, URL de média, 3D, dimension, couleur, mise en page ni autre fiche produit n'est touchée.

## Restauration

Réinjecter le JSON correspondant sur le même identifiant de document, via l'Admin SDK (service account / ADC d'impersonation), par exemple :

```js
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');

const app = initializeApp({ credential: applicationDefault(), projectId: 'pixiatech-client' });
const db = getFirestore(app);

(async () => {
  await db.collection('site_web_products').doc('ecrans-led-interieurs')
    .set(JSON.parse(fs.readFileSync('site_web_products__ecrans-led-interieurs.json', 'utf8')));
  await db.collection('siteWebCms').doc('product__ecrans-led-interieurs')
    .set(JSON.parse(fs.readFileSync('siteWebCms__product__ecrans-led-interieurs.json', 'utf8')));
  console.log('Restauration terminée');
  await app.delete();
})();
```

> Attention : `set()` sans `merge` remplace intégralement le document — c'est le comportement voulu pour une restauration.
