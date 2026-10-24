// ERZEUGT von werkzeug/quellen/erzeuge.cjs aus werkzeug/quellen/quellen.json — nicht von Hand ändern.
// Autoren, Titel, Jahr und Zeitschrift kommen von Crossref (DOI), PubMed (PMID) oder Open Library (ISBN).
export type Quelle = { autoren: string; jahr: number; titel: string; zeitschrift?: string; band?: string; seiten?: string; verlag?: string; doi?: string; pmid?: string; isbn?: string; geprueft: "crossref" | "pubmed" | "openlibrary" };
export type QuellenTeil = { titel?: string; quellen: Quelle[] };
export type QuellenGruppe = { titel: string; teile: QuellenTeil[] };

/** Tag, an dem die Angaben bei Crossref, PubMed und Open Library abgeglichen wurden. */
export const QUELLEN_STAND = "2026-10-24";

export const QUELLEN_GRUPPEN: QuellenGruppe[] = [
  {
    "titel": "Trainingssteuerung und Periodisierung",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Seiler, S.",
            "jahr": 2010,
            "titel": "What is Best Practice for Training Intensity and Duration Distribution in Endurance Athletes?",
            "zeitschrift": "International Journal of Sports Physiology and Performance",
            "band": "5(3)",
            "seiten": "276–291",
            "doi": "10.1123/ijspp.5.3.276",
            "geprueft": "crossref"
          },
          {
            "autoren": "Stöggl, T. & Sperlich, B.",
            "jahr": 2014,
            "titel": "Polarized training has greater impact on key endurance variables than threshold, high intensity, or high volume training",
            "zeitschrift": "Frontiers in Physiology",
            "band": "5",
            "seiten": "",
            "doi": "10.3389/fphys.2014.00033",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rønnestad, B. R., Hansen, J. & Ellefsen, S.",
            "jahr": 2014,
            "titel": "Block periodization of high-intensity aerobic intervals provides superior training effects in trained cyclists",
            "zeitschrift": "Scandinavian Journal of Medicine & Science in Sports",
            "band": "24(1)",
            "seiten": "34–42",
            "doi": "10.1111/j.1600-0838.2012.01485.x",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rønnestad, B. R. et al.",
            "jahr": 2014,
            "titel": "Effects of 12 weeks of block periodization on performance and performance indices in well-trained cyclists",
            "zeitschrift": "Scandinavian Journal of Medicine & Science in Sports",
            "band": "24(2)",
            "seiten": "327–335",
            "doi": "10.1111/sms.12016",
            "geprueft": "crossref"
          },
          {
            "autoren": "Issurin, V. B.",
            "jahr": 2010,
            "titel": "New Horizons for the Methodology and Physiology of Training Periodization",
            "zeitschrift": "Sports Medicine",
            "band": "40(3)",
            "seiten": "189–206",
            "doi": "10.2165/11319770-000000000-00000",
            "geprueft": "crossref"
          },
          {
            "autoren": "Kelemen, B., Benczenleitner, O. & Tóth, L.",
            "jahr": 2023,
            "titel": "Norwegian double-threshold method in distance running",
            "zeitschrift": "Scientific Journal of Sport and Performance",
            "band": "3(1)",
            "seiten": "38–46",
            "doi": "10.55860/nbxv4075",
            "geprueft": "crossref"
          },
          {
            "autoren": "Calvert, T. W. et al.",
            "jahr": 1976,
            "titel": "A Systems Model of the Effects of Training on Physical Performance",
            "zeitschrift": "IEEE Transactions on Systems, Man, and Cybernetics",
            "band": "SMC-6(2)",
            "seiten": "94–102",
            "doi": "10.1109/tsmc.1976.5409179",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rosenblat, M. A., Perrotta, A. S. & Vicenzino, B.",
            "jahr": 2019,
            "titel": "Polarized vs. Threshold Training Intensity Distribution on Endurance Sport Performance: A Systematic Review and Meta-Analysis of Randomized Controlled Trials",
            "zeitschrift": "Journal of Strength and Conditioning Research",
            "band": "33(12)",
            "seiten": "3491–3500",
            "doi": "10.1519/jsc.0000000000002618",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rønnestad, B. R. et al.",
            "jahr": 2020,
            "titel": "Superior performance improvements in elite cyclists following short-interval vs effort-matched long-interval training",
            "zeitschrift": "Scandinavian Journal of Medicine & Science in Sports",
            "band": "30(5)",
            "seiten": "849–857",
            "doi": "10.1111/sms.13627",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rønnestad, B. R. et al.",
            "jahr": 2021,
            "titel": "Superior Physiological Adaptations After a Microcycle of Short Intervals Versus Long Intervals in Cyclists",
            "zeitschrift": "International Journal of Sports Physiology and Performance",
            "band": "16(10)",
            "seiten": "1432–1438",
            "doi": "10.1123/ijspp.2020-0647",
            "geprueft": "crossref"
          },
          {
            "autoren": "Bossi, A. H. et al.",
            "jahr": 2020,
            "titel": "Optimizing Interval Training Through Power-Output Variation Within the Work Intervals",
            "zeitschrift": "International Journal of Sports Physiology and Performance",
            "band": "15(7)",
            "seiten": "982–989",
            "doi": "10.1123/ijspp.2019-0260",
            "geprueft": "crossref"
          },
          {
            "autoren": "Tanaka, H. & Seals, D. R.",
            "jahr": 2008,
            "titel": "Endurance exercise performance in Masters athletes: age-associated changes and underlying physiological mechanisms",
            "zeitschrift": "The Journal of Physiology",
            "band": "586(1)",
            "seiten": "55–63",
            "doi": "10.1113/jphysiol.2007.141879",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Belastung und Erholung",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Saw, A. E., Main, L. C. & Gastin, P. B.",
            "jahr": 2016,
            "titel": "Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures: a systematic review",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "50(5)",
            "seiten": "281–291",
            "doi": "10.1136/bjsports-2015-094758",
            "geprueft": "crossref"
          },
          {
            "autoren": "Foster, C. et al.",
            "jahr": 2001,
            "titel": "A New Approach to Monitoring Exercise Training",
            "zeitschrift": "Journal of Strength and Conditioning Research",
            "band": "15(1)",
            "seiten": "109–115",
            "doi": "10.1519/00124278-200102000-00019",
            "geprueft": "crossref"
          },
          {
            "autoren": "Haddad, M. et al.",
            "jahr": 2017,
            "titel": "Session-RPE Method for Training Load Monitoring: Validity, Ecological Usefulness, and Influencing Factors",
            "zeitschrift": "Frontiers in Neuroscience",
            "band": "11",
            "seiten": "612",
            "doi": "10.3389/fnins.2017.00612",
            "geprueft": "crossref"
          },
          {
            "autoren": "Claudino, J. G. et al.",
            "jahr": 2017,
            "titel": "The countermovement jump to monitor neuromuscular status: A meta-analysis",
            "zeitschrift": "Journal of Science and Medicine in Sport",
            "band": "20(4)",
            "seiten": "397–402",
            "doi": "10.1016/j.jsams.2016.08.011",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rebelo, A. et al.",
            "jahr": 2026,
            "titel": "Monitoring Training Effects in Athletes: A Multidimensional Framework for Decision-Making",
            "zeitschrift": "Sports Medicine",
            "band": "56(7)",
            "seiten": "1603–1624",
            "doi": "10.1007/s40279-026-02417-4",
            "geprueft": "crossref"
          },
          {
            "autoren": "Granero-Gallegos, A. et al.",
            "jahr": 2020,
            "titel": "HRV-Based Training for Improving VO2max in Endurance Athletes. A Systematic Review with Meta-Analysis",
            "zeitschrift": "International Journal of Environmental Research and Public Health",
            "band": "17(21)",
            "seiten": "7999",
            "doi": "10.3390/ijerph17217999",
            "geprueft": "crossref"
          },
          {
            "autoren": "Manresa-Rocamora, A. et al.",
            "jahr": 2021,
            "titel": "Heart Rate Variability-Guided Training for Enhancing Cardiac-Vagal Modulation, Aerobic Fitness, and Endurance Performance: A Methodological Systematic Review with Meta-Analysis",
            "zeitschrift": "International Journal of Environmental Research and Public Health",
            "band": "18(19)",
            "seiten": "10299",
            "doi": "10.3390/ijerph181910299",
            "geprueft": "crossref"
          },
          {
            "autoren": "Meeusen, R., Duclos, M., Foster, C. et al.",
            "jahr": 2013,
            "titel": "Prevention, Diagnosis, and Treatment of the Overtraining Syndrome",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "45(1)",
            "seiten": "186–205",
            "doi": "10.1249/mss.0b013e318279a10a",
            "geprueft": "crossref"
          },
          {
            "autoren": "Impellizzeri, F. M. et al.",
            "jahr": 2020,
            "titel": "Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls",
            "zeitschrift": "International Journal of Sports Physiology and Performance",
            "band": "15(6)",
            "seiten": "907–913",
            "doi": "10.1123/ijspp.2019-0864",
            "geprueft": "crossref"
          },
          {
            "autoren": "Núñez-Cortés, R. et al.",
            "jahr": 2022,
            "titel": "Handgrip strength measurement protocols for all-cause and cause-specific mortality outcomes in more than 3 million participants: A systematic review and meta-regression analysis",
            "zeitschrift": "Clinical Nutrition",
            "band": "41(11)",
            "seiten": "2473–2489",
            "doi": "10.1016/j.clnu.2022.09.006",
            "geprueft": "crossref"
          },
          {
            "autoren": "Foster, C.",
            "jahr": 1998,
            "titel": "Monitoring training in athletes with reference to overtraining syndrome",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "30(7)",
            "seiten": "1164–1168",
            "doi": "10.1097/00005768-199807000-00023",
            "geprueft": "crossref"
          },
          {
            "autoren": "Borges, N. et al.",
            "jahr": 2016,
            "titel": "Age-Related Changes in Performance and Recovery Kinetics in Masters Athletes: A Narrative Review",
            "zeitschrift": "Journal of Aging and Physical Activity",
            "band": "24(1)",
            "seiten": "149–157",
            "doi": "10.1123/japa.2015-0021",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Krafttraining und Verletzungsvorbeugung",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Rønnestad, B. R. & Mujika, I.",
            "jahr": 2014,
            "titel": "Optimizing strength training for running and cycling endurance performance: A review",
            "zeitschrift": "Scandinavian Journal of Medicine & Science in Sports",
            "band": "24(4)",
            "seiten": "603–612",
            "doi": "10.1111/sms.12104",
            "geprueft": "crossref"
          },
          {
            "autoren": "Rønnestad, B. R., Hansen, E. A. & Raastad, T.",
            "jahr": 2010,
            "titel": "In-season strength maintenance training increases well-trained cyclists’ performance",
            "zeitschrift": "European Journal of Applied Physiology",
            "band": "110(6)",
            "seiten": "1269–1282",
            "doi": "10.1007/s00421-010-1622-4",
            "geprueft": "crossref"
          },
          {
            "autoren": "Blagrove, R. C., Howatson, G. & Hayes, P. R.",
            "jahr": 2018,
            "titel": "Effects of Strength Training on the Physiological Determinants of Middle- and Long-Distance Running Performance: A Systematic Review",
            "zeitschrift": "Sports Medicine",
            "band": "48(5)",
            "seiten": "1117–1149",
            "doi": "10.1007/s40279-017-0835-7",
            "geprueft": "crossref"
          },
          {
            "autoren": "Beattie, K. et al.",
            "jahr": 2014,
            "titel": "The Effect of Strength Training on Performance in Endurance Athletes",
            "zeitschrift": "Sports Medicine",
            "band": "44(6)",
            "seiten": "845–865",
            "doi": "10.1007/s40279-014-0157-y",
            "geprueft": "crossref"
          },
          {
            "autoren": "Hickson, R. C.",
            "jahr": 1980,
            "titel": "Interference of strength development by simultaneously training for strength and endurance",
            "zeitschrift": "European Journal of Applied Physiology and Occupational Physiology",
            "band": "45(2-3)",
            "seiten": "255–263",
            "doi": "10.1007/bf00421333",
            "geprueft": "crossref"
          },
          {
            "autoren": "Lauersen, J. B., Bertelsen, D. M. & Andersen, L. B.",
            "jahr": 2014,
            "titel": "The effectiveness of exercise interventions to prevent sports injuries: a systematic review and meta-analysis of randomised controlled trials",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "48(11)",
            "seiten": "871–877",
            "doi": "10.1136/bjsports-2013-092538",
            "geprueft": "crossref"
          },
          {
            "autoren": "Petersen, J. et al.",
            "jahr": 2011,
            "titel": "Preventive Effect of Eccentric Training on Acute Hamstring Injuries in Men’s Soccer",
            "zeitschrift": "The American Journal of Sports Medicine",
            "band": "39(11)",
            "seiten": "2296–2303",
            "doi": "10.1177/0363546511419277",
            "geprueft": "crossref"
          },
          {
            "autoren": "Griffin, L. Y. et al.",
            "jahr": 2006,
            "titel": "Understanding and Preventing Noncontact Anterior Cruciate Ligament Injuries",
            "zeitschrift": "The American Journal of Sports Medicine",
            "band": "34(9)",
            "seiten": "1512–1532",
            "doi": "10.1177/0363546506286866",
            "geprueft": "crossref"
          },
          {
            "autoren": "Schuster Brandt Frandsen, J. et al.",
            "jahr": 2025,
            "titel": "How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "59(17)",
            "seiten": "1203–1210",
            "doi": "10.1136/bjsports-2024-109380",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Tapering",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Mujika, I. & Padilla, S.",
            "jahr": 2003,
            "titel": "Scientific Bases for Precompetition Tapering Strategies",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "35(7)",
            "seiten": "1182–1187",
            "doi": "10.1249/01.mss.0000074448.73931.11",
            "geprueft": "crossref"
          },
          {
            "autoren": "Bosquet, L. et al.",
            "jahr": 2007,
            "titel": "Effects of Tapering on Performance",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "39(8)",
            "seiten": "1358–1365",
            "doi": "10.1249/mss.0b013e31806010e0",
            "geprueft": "crossref"
          },
          {
            "autoren": "Wang, Z. et al.",
            "jahr": 2023,
            "titel": "Effects of tapering on performance in endurance athletes: A systematic review and meta-analysis",
            "zeitschrift": "PLOS ONE",
            "band": "18(5)",
            "seiten": "e0282838",
            "doi": "10.1371/journal.pone.0282838",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Höhe und Hitze",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Chapman, R. F. et al.",
            "jahr": 2014,
            "titel": "Timing of return from altitude training for optimal sea level performance",
            "zeitschrift": "Journal of Applied Physiology",
            "band": "116(7)",
            "seiten": "837–843",
            "doi": "10.1152/japplphysiol.00663.2013",
            "geprueft": "crossref"
          },
          {
            "autoren": "Saunders, P. U. et al.",
            "jahr": 2019,
            "titel": "Special Environments: Altitude and Heat",
            "zeitschrift": "International Journal of Sport Nutrition and Exercise Metabolism",
            "band": "29(2)",
            "seiten": "210–219",
            "doi": "10.1123/ijsnem.2018-0256",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Ernährung, Energie und Flüssigkeit",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Mifflin, M. et al.",
            "jahr": 1990,
            "titel": "A new predictive equation for resting energy expenditure in healthy individuals",
            "zeitschrift": "The American Journal of Clinical Nutrition",
            "band": "51(2)",
            "seiten": "241–247",
            "doi": "10.1093/ajcn/51.2.241",
            "geprueft": "crossref"
          },
          {
            "autoren": "Cunningham, J. J.",
            "jahr": 1980,
            "titel": "A reanalysis of the factors influencing basal metabolic rate in normal adults",
            "zeitschrift": "The American Journal of Clinical Nutrition",
            "band": "33(11)",
            "seiten": "2372–2374",
            "doi": "10.1093/ajcn/33.11.2372",
            "geprueft": "crossref"
          },
          {
            "autoren": "ten Haaf, T. & Weijs, P. J. M.",
            "jahr": 2014,
            "titel": "Resting Energy Expenditure Prediction in Recreational Athletes of 18–35 Years: Confirmation of Cunningham Equation and an Improved Weight-Based Alternative",
            "zeitschrift": "PLoS ONE",
            "band": "9(10)",
            "seiten": "e108460",
            "doi": "10.1371/journal.pone.0108460",
            "geprueft": "crossref"
          },
          {
            "autoren": "Herrmann, S. D. et al.",
            "jahr": 2024,
            "titel": "2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities",
            "zeitschrift": "Journal of Sport and Health Science",
            "band": "13(1)",
            "seiten": "6–12",
            "doi": "10.1016/j.jshs.2023.10.010",
            "geprueft": "crossref"
          },
          {
            "autoren": "American College of Sports Medicine, Sawka, M. N. et al.",
            "jahr": 2007,
            "titel": "Exercise and Fluid Replacement",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "39(2)",
            "seiten": "377–390",
            "doi": "10.1249/mss.0b013e31802ca597",
            "geprueft": "crossref"
          },
          {
            "autoren": "EFSA Panel on Dietetic Products, Nutrition and Allergies (NDA)",
            "jahr": 2010,
            "titel": "Scientific Opinion on Dietary Reference Values for water",
            "zeitschrift": "EFSA Journal",
            "band": "8(3)",
            "seiten": "",
            "doi": "10.2903/j.efsa.2010.1459",
            "geprueft": "crossref"
          },
          {
            "autoren": "Jones, A. M.",
            "jahr": 2014,
            "titel": "Dietary Nitrate Supplementation and Exercise Performance",
            "zeitschrift": "Sports Medicine",
            "band": "44(S1)",
            "seiten": "35–45",
            "doi": "10.1007/s40279-014-0149-y",
            "geprueft": "crossref"
          },
          {
            "autoren": "Jeukendrup, A.",
            "jahr": 2014,
            "titel": "A Step Towards Personalized Sports Nutrition: Carbohydrate Intake During Exercise",
            "zeitschrift": "Sports Medicine",
            "band": "44(S1)",
            "seiten": "25–33",
            "doi": "10.1007/s40279-014-0148-z",
            "geprueft": "crossref"
          },
          {
            "autoren": "Mountjoy, M. et al.",
            "jahr": 2014,
            "titel": "The IOC consensus statement: beyond the Female Athlete Triad—Relative Energy Deficiency in Sport (RED-S)",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "48(7)",
            "seiten": "491–497",
            "doi": "10.1136/bjsports-2014-093502",
            "geprueft": "crossref"
          },
          {
            "autoren": "Mountjoy, M. et al.",
            "jahr": 2018,
            "titel": "IOC consensus statement on relative energy deficiency in sport (RED-S): 2018 update",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "52(11)",
            "seiten": "687–697",
            "doi": "10.1136/bjsports-2018-099193",
            "geprueft": "crossref"
          },
          {
            "autoren": "Mountjoy, M. et al.",
            "jahr": 2023,
            "titel": "2023 International Olympic Committee’s (IOC) consensus statement on Relative Energy Deficiency in Sport (REDs)",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "57(17)",
            "seiten": "1073–1098",
            "doi": "10.1136/bjsports-2023-106994",
            "geprueft": "crossref"
          },
          {
            "autoren": "Melin, A. et al.",
            "jahr": 2014,
            "titel": "The LEAF questionnaire: a screening tool for the identification of female athletes at risk for the female athlete triad",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "48(7)",
            "seiten": "540–545",
            "doi": "10.1136/bjsports-2013-093240",
            "geprueft": "crossref"
          },
          {
            "autoren": "Lundy, B. et al.",
            "jahr": 2022,
            "titel": "Screening for Low Energy Availability in Male Athletes: Attempted Validation of LEAM-Q",
            "zeitschrift": "Nutrients",
            "band": "14(9)",
            "seiten": "1873",
            "doi": "10.3390/nu14091873",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Bergauf und bergab",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Minetti, A. E. et al.",
            "jahr": 2002,
            "titel": "Energy cost of walking and running at extreme uphill and downhill slopes",
            "zeitschrift": "Journal of Applied Physiology",
            "band": "93(3)",
            "seiten": "1039–1046",
            "doi": "10.1152/japplphysiol.01177.2001",
            "geprueft": "crossref"
          },
          {
            "autoren": "Byrnes, W. C. et al.",
            "jahr": 1985,
            "titel": "Delayed onset muscle soreness following repeated bouts of downhill running",
            "zeitschrift": "Journal of Applied Physiology",
            "band": "59(3)",
            "seiten": "710–715",
            "doi": "10.1152/jappl.1985.59.3.710",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Motocross",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Konttinen, T., Häkkinen, K. & Kyröläinen, H.",
            "jahr": 2007,
            "titel": "Cardiopulmonary loading in motocross riding",
            "zeitschrift": "Journal of Sports Sciences",
            "band": "25(9)",
            "seiten": "995–999",
            "doi": "10.1080/02640410600944584",
            "geprueft": "crossref"
          },
          {
            "autoren": "Konttinen, T., Kyröläinen, H. & Häkkinen, K.",
            "jahr": 2008,
            "titel": "Cardiorespiratory and Neuromuscular Responses to Motocross Riding",
            "zeitschrift": "Journal of Strength and Conditioning Research",
            "band": "22(1)",
            "seiten": "202–209",
            "doi": "10.1519/jsc.0b013e31815f5831",
            "geprueft": "crossref"
          },
          {
            "autoren": "Ascensão, A. et al.",
            "jahr": 2008,
            "titel": "Physiological, biochemical and functional changes induced by a simulated 30 min off-road competitive motocross heat",
            "zeitschrift": "The Journal of Sports Medicine and Physical Fitness",
            "band": "48(3)",
            "seiten": "311–9",
            "pmid": "18974716",
            "geprueft": "pubmed"
          },
          {
            "autoren": "Gobbi, A. W. et al.",
            "jahr": 2005,
            "titel": "Physiological characteristics of top level off-road motorcyclists",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "39(12)",
            "seiten": "927–931",
            "doi": "10.1136/bjsm.2005.018291",
            "geprueft": "crossref"
          },
          {
            "autoren": "Simões, V. R. et al.",
            "jahr": 2016,
            "titel": "Neuromuscular and Blood Lactate Response After a Motocross Training Session in Amateur Riders",
            "zeitschrift": "Asian Journal of Sports Medicine",
            "band": "7(2)",
            "seiten": "",
            "doi": "10.5812/asjsm.23805",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Athletinnen",
    "teile": [
      {
        "titel": "Zyklus und Leistung",
        "quellen": [
          {
            "autoren": "McNulty, K. L. et al.",
            "jahr": 2020,
            "titel": "The Effects of Menstrual Cycle Phase on Exercise Performance in Eumenorrheic Women: A Systematic Review and Meta-Analysis",
            "zeitschrift": "Sports Medicine",
            "band": "50(10)",
            "seiten": "1813–1827",
            "doi": "10.1007/s40279-020-01319-3",
            "geprueft": "crossref"
          },
          {
            "autoren": "Colenso-Semple, L. M. et al.",
            "jahr": 2023,
            "titel": "Current evidence shows no influence of women's menstrual cycle phase on acute strength performance or adaptations to resistance exercise training",
            "zeitschrift": "Frontiers in Sports and Active Living",
            "band": "5",
            "seiten": "1054542",
            "doi": "10.3389/fspor.2023.1054542",
            "geprueft": "crossref"
          },
          {
            "autoren": "Colenso-Semple, L. M. et al.",
            "jahr": 2025,
            "titel": "Menstrual cycle phase does not influence muscle protein synthesis or whole-body myofibrillar proteolysis in response to resistance exercise",
            "zeitschrift": "The Journal of Physiology",
            "band": "603(5)",
            "seiten": "1109–1121",
            "doi": "10.1113/jp287342",
            "geprueft": "crossref"
          },
          {
            "autoren": "Blagrove, R. C., Bruinvels, G. & Pedlar, C. R.",
            "jahr": 2020,
            "titel": "Variations in strength-related measures during the menstrual cycle in eumenorrheic women: A systematic review and meta-analysis",
            "zeitschrift": "Journal of Science and Medicine in Sport",
            "band": "23(12)",
            "seiten": "1220–1227",
            "doi": "10.1016/j.jsams.2020.04.022",
            "geprueft": "crossref"
          },
          {
            "autoren": "Bruinvels, G. et al.",
            "jahr": 2016,
            "titel": "The Prevalence and Impact of Heavy Menstrual Bleeding (Menorrhagia) in Elite and Non-Elite Athletes",
            "zeitschrift": "PLOS ONE",
            "band": "11(2)",
            "seiten": "e0149881",
            "doi": "10.1371/journal.pone.0149881",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Temperatur und Flüssigkeit",
        "quellen": [
          {
            "autoren": "Janse de Jonge, X. A. K. et al.",
            "jahr": 2012,
            "titel": "Exercise Performance over the Menstrual Cycle in Temperate and Hot, Humid Conditions",
            "zeitschrift": "Medicine & Science in Sports & Exercise",
            "band": "44(11)",
            "seiten": "2190–2198",
            "doi": "10.1249/mss.0b013e3182656f13",
            "geprueft": "crossref"
          },
          {
            "autoren": "Janse de Jonge, X. A. K.",
            "jahr": 2003,
            "titel": "Effects of the Menstrual Cycle on Exercise Performance",
            "zeitschrift": "Sports Medicine",
            "band": "33(11)",
            "seiten": "833–851",
            "doi": "10.2165/00007256-200333110-00004",
            "geprueft": "crossref"
          },
          {
            "autoren": "Stachenfeld, N. S., Silva, C. & Keefe, D. L.",
            "jahr": 2000,
            "titel": "Estrogen modifies the temperature effects of progesterone",
            "zeitschrift": "Journal of Applied Physiology",
            "band": "88(5)",
            "seiten": "1643–1649",
            "doi": "10.1152/jappl.2000.88.5.1643",
            "geprueft": "crossref"
          },
          {
            "autoren": "Lei, T.-H. et al.",
            "jahr": 2017,
            "titel": "Influence of menstrual phase and arid vs. humid heat stress on autonomic and behavioural thermoregulation during exercise in trained but unacclimated women",
            "zeitschrift": "The Journal of Physiology",
            "band": "595(9)",
            "seiten": "2823–2837",
            "doi": "10.1113/jp273176",
            "geprueft": "crossref"
          },
          {
            "autoren": "Baker, F. C., Siboza, F. & Fuller, A.",
            "jahr": 2020,
            "titel": "Temperature regulation in women: Effects of the menstrual cycle",
            "zeitschrift": "Temperature",
            "band": "7(3)",
            "seiten": "226–262",
            "doi": "10.1080/23328940.2020.1735927",
            "geprueft": "crossref"
          },
          {
            "autoren": "Giersch, G. E. W. et al.",
            "jahr": 2020,
            "titel": "Fluid Balance and Hydration Considerations for Women: Review and Future Directions",
            "zeitschrift": "Sports Medicine",
            "band": "50(2)",
            "seiten": "253–261",
            "doi": "10.1007/s40279-019-01206-6",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Herzfrequenzvariabilität",
        "quellen": [
          {
            "autoren": "de Jager, E. et al.",
            "jahr": 2026,
            "titel": "Wearable-Derived Heart Rate Variability Across the Menstrual Cycle, Hormonal Contraceptive Use, and Reproductive Life Stages in Females: A Living Systematic Review",
            "zeitschrift": "Sports Medicine",
            "band": "56(5)",
            "seiten": "1153–1173",
            "doi": "10.1007/s40279-025-02388-y",
            "geprueft": "crossref"
          },
          {
            "autoren": "Dupuit, M. et al.",
            "jahr": 2025,
            "titel": "Heart Rate Variability Measurements Across the Menstrual Cycle and Oral Contraceptive Phases in Two Olympian Female Swimmers: A Case Report",
            "zeitschrift": "Sports",
            "band": "13(6)",
            "seiten": "185",
            "doi": "10.3390/sports13060185",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Energie und Eisen",
        "quellen": [
          {
            "autoren": "Gimunová, M. et al.",
            "jahr": 2022,
            "titel": "The Prevalence of Menstrual Cycle Disorders in Female Athletes from Different Sports Disciplines: A Rapid Review",
            "zeitschrift": "International Journal of Environmental Research and Public Health",
            "band": "19(21)",
            "seiten": "14243",
            "doi": "10.3390/ijerph192114243",
            "geprueft": "crossref"
          },
          {
            "autoren": "Pengelly, M. et al.",
            "jahr": 2025,
            "titel": "Iron deficiency, supplementation, and sports performance in female athletes: A systematic review",
            "zeitschrift": "Journal of Sport and Health Science",
            "band": "14",
            "seiten": "101009",
            "doi": "10.1016/j.jshs.2024.101009",
            "geprueft": "crossref"
          },
          {
            "autoren": "Clénin, G. et al.",
            "jahr": 2015,
            "titel": "Iron deficiency in sports – definition, influence on performance and therapy",
            "zeitschrift": "Swiss Medical Weekly",
            "band": "145(4344)",
            "seiten": "w14196",
            "doi": "10.4414/smw.2015.14196",
            "geprueft": "crossref"
          },
          {
            "autoren": "Sinclair, L. M. & Hinton, P. S.",
            "jahr": 2005,
            "titel": "Prevalence of Iron Deficiency with and without Anemia in Recreationally Active Men and Women",
            "zeitschrift": "Journal of the American Dietetic Association",
            "band": "105(6)",
            "seiten": "975–978",
            "doi": "10.1016/j.jada.2005.03.005",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Verletzung und Verhütung",
        "quellen": [
          {
            "autoren": "Herzberg, S. D. et al.",
            "jahr": 2017,
            "titel": "The Effect of Menstrual Cycle and Contraceptives on ACL Injuries and Laxity: A Systematic Review and Meta-analysis",
            "zeitschrift": "Orthopaedic Journal of Sports Medicine",
            "band": "5(7)",
            "seiten": "2325967117718781",
            "doi": "10.1177/2325967117718781",
            "geprueft": "crossref"
          },
          {
            "autoren": "Hewett, T. E., Zazulak, B. T. & Myer, G. D.",
            "jahr": 2007,
            "titel": "Effects of the Menstrual Cycle on Anterior Cruciate Ligament Injury Risk",
            "zeitschrift": "The American Journal of Sports Medicine",
            "band": "35(4)",
            "seiten": "659–668",
            "doi": "10.1177/0363546506295699",
            "geprueft": "crossref"
          },
          {
            "autoren": "White, L. et al.",
            "jahr": 2023,
            "titel": "Combined hormonal contraceptive use is not protective against musculoskeletal conditions or injuries: a systematic review with data from 5 million females",
            "zeitschrift": "British Journal of Sports Medicine",
            "band": "57(18)",
            "seiten": "1195–1202",
            "doi": "10.1136/bjsports-2022-106519",
            "geprueft": "crossref"
          },
          {
            "autoren": "Elliott-Sale, K. J. et al.",
            "jahr": 2020,
            "titel": "The Effects of Oral Contraceptives on Exercise Performance in Women: A Systematic Review and Meta-analysis",
            "zeitschrift": "Sports Medicine",
            "band": "50(10)",
            "seiten": "1785–1812",
            "doi": "10.1007/s40279-020-01317-5",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Menopause und Knochen",
        "quellen": [
          {
            "autoren": "Watson, S. L. et al.",
            "jahr": 2018,
            "titel": "High-Intensity Resistance and Impact Training Improves Bone Mineral Density and Physical Function in Postmenopausal Women With Osteopenia and Osteoporosis: The LIFTMOR Randomized Controlled Trial",
            "zeitschrift": "Journal of Bone and Mineral Research",
            "band": "33(2)",
            "seiten": "211–220",
            "doi": "10.1002/jbmr.3284",
            "geprueft": "crossref"
          },
          {
            "autoren": "Zhao, F. et al.",
            "jahr": 2025,
            "titel": "Optimal resistance training parameters for improving bone mineral density in postmenopausal women: a systematic review and meta-analysis",
            "zeitschrift": "Journal of Orthopaedic Surgery and Research",
            "band": "20(1)",
            "seiten": "523",
            "doi": "10.1186/s13018-025-05890-1",
            "geprueft": "crossref"
          },
          {
            "autoren": "Kumar, S. et al.",
            "jahr": 2025,
            "titel": "Exercise for Postmenopausal Bone Health – Can We Raise the Bar?",
            "zeitschrift": "Current Osteoporosis Reports",
            "band": "23(1)",
            "seiten": "20",
            "doi": "10.1007/s11914-025-00912-7",
            "geprueft": "crossref"
          }
        ]
      },
      {
        "titel": "Forschungslage",
        "quellen": [
          {
            "autoren": "Cowley, E. S. et al.",
            "jahr": 2021,
            "titel": "“Invisible Sportswomen”: The Sex Data Gap in Sport and Exercise Science Research",
            "zeitschrift": "Women in Sport and Physical Activity Journal",
            "band": "29(2)",
            "seiten": "146–151",
            "doi": "10.1123/wspaj.2021-0028",
            "geprueft": "crossref"
          }
        ]
      }
    ]
  },
  {
    "titel": "Bücher",
    "teile": [
      {
        "quellen": [
          {
            "autoren": "Daniels, J.",
            "jahr": 2021,
            "titel": "Daniels' Running Formula",
            "verlag": "Human Kinetics",
            "isbn": "9781718203662",
            "geprueft": "openlibrary"
          },
          {
            "autoren": "Allen, H., Coggan, A. R. & McGregor, S.",
            "jahr": 2019,
            "titel": "Training and Racing with a Power Meter",
            "verlag": "VeloPress",
            "isbn": "9781948006101",
            "geprueft": "openlibrary"
          }
        ]
      }
    ]
  }
];
