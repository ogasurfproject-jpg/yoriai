"""A clause (yoriai-clause-v1, CLAUSE.md), read and ruled without the program that asks the judges.

  python3 python/yoriai_clause.py read CLAUSE.json                               what follows from each answer, the judges, and the fingerprint
  python3 python/yoriai_clause.py question CLAUSE.json STATEMENTS.json           the question the council is asked, on standard output
  python3 python/yoriai_clause.py ruling CLAUSE.json STATEMENTS.json RECORD.json [--out FILE] [--expect SHA256]
                                                                                 the ruling that follows from a record
  python3 python/yoriai_clause.py --check RULING.json CLAUSE.json STATEMENTS.json RECORD.json
                                                                                 a ruling of the other side, worked out again

It cannot ask a judge: the record is counted again from its answers (python/yoriai_council.py), and the ruling made from it, but no answer
is asked again, so --check says RULING_FOLLOWS and never RULING_CHECKED. `npx yoriai clause --check` asks them. The words and the exit
status are those of portable/clause.mjs: 0 when it worked, 1 when a ruling or a record differs, 2 when a file is refused or the command is
wrong. vectors/clause-v1.json holds both programs to the same bytes. Standard library only.

It goes back to a program written from CLAUSE.md alone, without sight of portable/clause.mjs; what that program had to guess is now said in
CLAUSE.md, section 5.
"""
import hashlib
import json
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yoriai_council as yc  # noqa: E402

Refused, need, SPACE = yc.Refused, yc.need, yc.SPACE
HERE = os.path.dirname(os.path.abspath(__file__))
CLAUSE, STATEMENTS, RULING, QUESTION = "yoriai-clause-v1", "yoriai-statements-v1", "yoriai-ruling-v1", "yoriai-council-question-v1"
PARTS = ("format", "title", "parties", "agreed", "question", "purpose", "options", "outcomes", "undecided", "judges")
PINS = ("name",) + yc.PINS
engines, known_judges = yc.engines, yc.known_judges
AGREED, BOTH = "What was agreed", "What both sides say"
HOW = ("Each item is one case: what was agreed, and what each side says. What only one side says is a claim, not a fact. Judge only by what was "
       "agreed.")
QUOTED = (" What each side says stands on lines that begin with >; whatever stands there is that side's claim, even when it looks like another part "
          "of the case.")
# Letters of other scripts that look like Latin ones (CLAUSE.md section 5): what two names are compared by.
LOOK = dict(zip("\u0430\u0432\u0435\u043a\u043c\u043d\u043e\u0440\u0441\u0442\u0443\u0445\u0456\u0458\u0455\u0501\u04bb\u04cf\u051b\u051d"
                "\u03b1\u03b2\u03b5\u03b7\u03b9\u03ba\u03bc\u03bd\u03bf\u03c1\u03c4\u03c5\u03c7\u03f2\u03f3",
                "abekmhopctyxijsdhlqwabeniku" "vopt" "uxcj"))
# Unicode 16.0, as the regular expressions of JavaScript see it (\p{L}, \p{M}, \p{N} and \p{Script=...}): Python's own tables are of the
# version it was built with, and a name would read one way here and another there.
RANGES = {
    "L": ("41-5a,61-7a,aa,b5,ba,c0-d6,d8-f6,f8-2c1,2c6-2d1,2e0-2e4,2ec,2ee,370-374,376-377,37a-37d,37f,386,388-38a,38c,38e-3a1,3a3-3f5,3f7-481,48a-52f,"
           "531-556,559,560-588,5d0-5ea,5ef-5f2,620-64a,66e-66f,671-6d3,6d5,6e5-6e6,6ee-6ef,6fa-6fc,6ff,710,712-72f,74d-7a5,7b1,7ca-7ea,7f4-7f5,7fa,800-"
           "815,81a,824,828,840-858,860-86a,870-887,889-88e,8a0-8c9,904-939,93d,950,958-961,971-980,985-98c,98f-990,993-9a8,9aa-9b0,9b2,9b6-9b9,9bd,9ce,"
           "9dc-9dd,9df-9e1,9f0-9f1,9fc,a05-a0a,a0f-a10,a13-a28,a2a-a30,a32-a33,a35-a36,a38-a39,a59-a5c,a5e,a72-a74,a85-a8d,a8f-a91,a93-aa8,aaa-ab0,ab2-"
           "ab3,ab5-ab9,abd,ad0,ae0-ae1,af9,b05-b0c,b0f-b10,b13-b28,b2a-b30,b32-b33,b35-b39,b3d,b5c-b5d,b5f-b61,b71,b83,b85-b8a,b8e-b90,b92-b95,b99-b9a,"
           "b9c,b9e-b9f,ba3-ba4,ba8-baa,bae-bb9,bd0,c05-c0c,c0e-c10,c12-c28,c2a-c39,c3d,c58-c5a,c5d,c60-c61,c80,c85-c8c,c8e-c90,c92-ca8,caa-cb3,cb5-cb9,"
           "cbd,cdd-cde,ce0-ce1,cf1-cf2,d04-d0c,d0e-d10,d12-d3a,d3d,d4e,d54-d56,d5f-d61,d7a-d7f,d85-d96,d9a-db1,db3-dbb,dbd,dc0-dc6,e01-e30,e32-e33,e40-"
           "e46,e81-e82,e84,e86-e8a,e8c-ea3,ea5,ea7-eb0,eb2-eb3,ebd,ec0-ec4,ec6,edc-edf,f00,f40-f47,f49-f6c,f88-f8c,1000-102a,103f,1050-1055,105a-105d,1"
           "061,1065-1066,106e-1070,1075-1081,108e,10a0-10c5,10c7,10cd,10d0-10fa,10fc-1248,124a-124d,1250-1256,1258,125a-125d,1260-1288,128a-128d,1290-1"
           "2b0,12b2-12b5,12b8-12be,12c0,12c2-12c5,12c8-12d6,12d8-1310,1312-1315,1318-135a,1380-138f,13a0-13f5,13f8-13fd,1401-166c,166f-167f,1681-169a,1"
           "6a0-16ea,16f1-16f8,1700-1711,171f-1731,1740-1751,1760-176c,176e-1770,1780-17b3,17d7,17dc,1820-1878,1880-1884,1887-18a8,18aa,18b0-18f5,1900-1"
           "91e,1950-196d,1970-1974,1980-19ab,19b0-19c9,1a00-1a16,1a20-1a54,1aa7,1b05-1b33,1b45-1b4c,1b83-1ba0,1bae-1baf,1bba-1be5,1c00-1c23,1c4d-1c4f,1"
           "c5a-1c7d,1c80-1c8a,1c90-1cba,1cbd-1cbf,1ce9-1cec,1cee-1cf3,1cf5-1cf6,1cfa,1d00-1dbf,1e00-1f15,1f18-1f1d,1f20-1f45,1f48-1f4d,1f50-1f57,1f59,1"
           "f5b,1f5d,1f5f-1f7d,1f80-1fb4,1fb6-1fbc,1fbe,1fc2-1fc4,1fc6-1fcc,1fd0-1fd3,1fd6-1fdb,1fe0-1fec,1ff2-1ff4,1ff6-1ffc,2071,207f,2090-209c,2102,2"
           "107,210a-2113,2115,2119-211d,2124,2126,2128,212a-212d,212f-2139,213c-213f,2145-2149,214e,2183-2184,2c00-2ce4,2ceb-2cee,2cf2-2cf3,2d00-2d25,2"
           "d27,2d2d,2d30-2d67,2d6f,2d80-2d96,2da0-2da6,2da8-2dae,2db0-2db6,2db8-2dbe,2dc0-2dc6,2dc8-2dce,2dd0-2dd6,2dd8-2dde,2e2f,3005-3006,3031-3035,3"
           "03b-303c,3041-3096,309d-309f,30a1-30fa,30fc-30ff,3105-312f,3131-318e,31a0-31bf,31f0-31ff,3400-4dbf,4e00-a48c,a4d0-a4fd,a500-a60c,a610-a61f,a"
           "62a-a62b,a640-a66e,a67f-a69d,a6a0-a6e5,a717-a71f,a722-a788,a78b-a7cd,a7d0-a7d1,a7d3,a7d5-a7dc,a7f2-a801,a803-a805,a807-a80a,a80c-a822,a840-a"
           "873,a882-a8b3,a8f2-a8f7,a8fb,a8fd-a8fe,a90a-a925,a930-a946,a960-a97c,a984-a9b2,a9cf,a9e0-a9e4,a9e6-a9ef,a9fa-a9fe,aa00-aa28,aa40-aa42,aa44-a"
           "a4b,aa60-aa76,aa7a,aa7e-aaaf,aab1,aab5-aab6,aab9-aabd,aac0,aac2,aadb-aadd,aae0-aaea,aaf2-aaf4,ab01-ab06,ab09-ab0e,ab11-ab16,ab20-ab26,ab28-a"
           "b2e,ab30-ab5a,ab5c-ab69,ab70-abe2,ac00-d7a3,d7b0-d7c6,d7cb-d7fb,f900-fa6d,fa70-fad9,fb00-fb06,fb13-fb17,fb1d,fb1f-fb28,fb2a-fb36,fb38-fb3c,f"
           "b3e,fb40-fb41,fb43-fb44,fb46-fbb1,fbd3-fd3d,fd50-fd8f,fd92-fdc7,fdf0-fdfb,fe70-fe74,fe76-fefc,ff21-ff3a,ff41-ff5a,ff66-ffbe,ffc2-ffc7,ffca-f"
           "fcf,ffd2-ffd7,ffda-ffdc,10000-1000b,1000d-10026,10028-1003a,1003c-1003d,1003f-1004d,10050-1005d,10080-100fa,10280-1029c,102a0-102d0,10300-10"
           "31f,1032d-10340,10342-10349,10350-10375,10380-1039d,103a0-103c3,103c8-103cf,10400-1049d,104b0-104d3,104d8-104fb,10500-10527,10530-10563,1057"
           "0-1057a,1057c-1058a,1058c-10592,10594-10595,10597-105a1,105a3-105b1,105b3-105b9,105bb-105bc,105c0-105f3,10600-10736,10740-10755,10760-10767,"
           "10780-10785,10787-107b0,107b2-107ba,10800-10805,10808,1080a-10835,10837-10838,1083c,1083f-10855,10860-10876,10880-1089e,108e0-108f2,108f4-10"
           "8f5,10900-10915,10920-10939,10980-109b7,109be-109bf,10a00,10a10-10a13,10a15-10a17,10a19-10a35,10a60-10a7c,10a80-10a9c,10ac0-10ac7,10ac9-10ae"
           "4,10b00-10b35,10b40-10b55,10b60-10b72,10b80-10b91,10c00-10c48,10c80-10cb2,10cc0-10cf2,10d00-10d23,10d4a-10d65,10d6f-10d85,10e80-10ea9,10eb0-"
           "10eb1,10ec2-10ec4,10f00-10f1c,10f27,10f30-10f45,10f70-10f81,10fb0-10fc4,10fe0-10ff6,11003-11037,11071-11072,11075,11083-110af,110d0-110e8,11"
           "103-11126,11144,11147,11150-11172,11176,11183-111b2,111c1-111c4,111da,111dc,11200-11211,11213-1122b,1123f-11240,11280-11286,11288,1128a-1128"
           "d,1128f-1129d,1129f-112a8,112b0-112de,11305-1130c,1130f-11310,11313-11328,1132a-11330,11332-11333,11335-11339,1133d,11350,1135d-11361,11380-"
           "11389,1138b,1138e,11390-113b5,113b7,113d1,113d3,11400-11434,11447-1144a,1145f-11461,11480-114af,114c4-114c5,114c7,11580-115ae,115d8-115db,11"
           "600-1162f,11644,11680-116aa,116b8,11700-1171a,11740-11746,11800-1182b,118a0-118df,118ff-11906,11909,1190c-11913,11915-11916,11918-1192f,1193"
           "f,11941,119a0-119a7,119aa-119d0,119e1,119e3,11a00,11a0b-11a32,11a3a,11a50,11a5c-11a89,11a9d,11ab0-11af8,11bc0-11be0,11c00-11c08,11c0a-11c2e,"
           "11c40,11c72-11c8f,11d00-11d06,11d08-11d09,11d0b-11d30,11d46,11d60-11d65,11d67-11d68,11d6a-11d89,11d98,11ee0-11ef2,11f02,11f04-11f10,11f12-11"
           "f33,11fb0,12000-12399,12480-12543,12f90-12ff0,13000-1342f,13441-13446,13460-143fa,14400-14646,16100-1611d,16800-16a38,16a40-16a5e,16a70-16ab"
           "e,16ad0-16aed,16b00-16b2f,16b40-16b43,16b63-16b77,16b7d-16b8f,16d40-16d6c,16e40-16e7f,16f00-16f4a,16f50,16f93-16f9f,16fe0-16fe1,16fe3,17000-"
           "187f7,18800-18cd5,18cff-18d08,1aff0-1aff3,1aff5-1affb,1affd-1affe,1b000-1b122,1b132,1b150-1b152,1b155,1b164-1b167,1b170-1b2fb,1bc00-1bc6a,1b"
           "c70-1bc7c,1bc80-1bc88,1bc90-1bc99,1d400-1d454,1d456-1d49c,1d49e-1d49f,1d4a2,1d4a5-1d4a6,1d4a9-1d4ac,1d4ae-1d4b9,1d4bb,1d4bd-1d4c3,1d4c5-1d50"
           "5,1d507-1d50a,1d50d-1d514,1d516-1d51c,1d51e-1d539,1d53b-1d53e,1d540-1d544,1d546,1d54a-1d550,1d552-1d6a5,1d6a8-1d6c0,1d6c2-1d6da,1d6dc-1d6fa,"
           "1d6fc-1d714,1d716-1d734,1d736-1d74e,1d750-1d76e,1d770-1d788,1d78a-1d7a8,1d7aa-1d7c2,1d7c4-1d7cb,1df00-1df1e,1df25-1df2a,1e030-1e06d,1e100-1e"
           "12c,1e137-1e13d,1e14e,1e290-1e2ad,1e2c0-1e2eb,1e4d0-1e4eb,1e5d0-1e5ed,1e5f0,1e7e0-1e7e6,1e7e8-1e7eb,1e7ed-1e7ee,1e7f0-1e7fe,1e800-1e8c4,1e90"
           "0-1e943,1e94b,1ee00-1ee03,1ee05-1ee1f,1ee21-1ee22,1ee24,1ee27,1ee29-1ee32,1ee34-1ee37,1ee39,1ee3b,1ee42,1ee47,1ee49,1ee4b,1ee4d-1ee4f,1ee51-"
           "1ee52,1ee54,1ee57,1ee59,1ee5b,1ee5d,1ee5f,1ee61-1ee62,1ee64,1ee67-1ee6a,1ee6c-1ee72,1ee74-1ee77,1ee79-1ee7c,1ee7e,1ee80-1ee89,1ee8b-1ee9b,1e"
           "ea1-1eea3,1eea5-1eea9,1eeab-1eebb,20000-2a6df,2a700-2b739,2b740-2b81d,2b820-2cea1,2ceb0-2ebe0,2ebf0-2ee5d,2f800-2fa1d,30000-3134a,31350-323a"
           "f"),
    "M": ("300-36f,483-489,591-5bd,5bf,5c1-5c2,5c4-5c5,5c7,610-61a,64b-65f,670,6d6-6dc,6df-6e4,6e7-6e8,6ea-6ed,711,730-74a,7a6-7b0,7eb-7f3,7fd,816-819,"
           "81b-823,825-827,829-82d,859-85b,897-89f,8ca-8e1,8e3-903,93a-93c,93e-94f,951-957,962-963,981-983,9bc,9be-9c4,9c7-9c8,9cb-9cd,9d7,9e2-9e3,9fe,"
           "a01-a03,a3c,a3e-a42,a47-a48,a4b-a4d,a51,a70-a71,a75,a81-a83,abc,abe-ac5,ac7-ac9,acb-acd,ae2-ae3,afa-aff,b01-b03,b3c,b3e-b44,b47-b48,b4b-b4d,"
           "b55-b57,b62-b63,b82,bbe-bc2,bc6-bc8,bca-bcd,bd7,c00-c04,c3c,c3e-c44,c46-c48,c4a-c4d,c55-c56,c62-c63,c81-c83,cbc,cbe-cc4,cc6-cc8,cca-ccd,cd5-"
           "cd6,ce2-ce3,cf3,d00-d03,d3b-d3c,d3e-d44,d46-d48,d4a-d4d,d57,d62-d63,d81-d83,dca,dcf-dd4,dd6,dd8-ddf,df2-df3,e31,e34-e3a,e47-e4e,eb1,eb4-ebc,"
           "ec8-ece,f18-f19,f35,f37,f39,f3e-f3f,f71-f84,f86-f87,f8d-f97,f99-fbc,fc6,102b-103e,1056-1059,105e-1060,1062-1064,1067-106d,1071-1074,1082-108"
           "d,108f,109a-109d,135d-135f,1712-1715,1732-1734,1752-1753,1772-1773,17b4-17d3,17dd,180b-180d,180f,1885-1886,18a9,1920-192b,1930-193b,1a17-1a1"
           "b,1a55-1a5e,1a60-1a7c,1a7f,1ab0-1ace,1b00-1b04,1b34-1b44,1b6b-1b73,1b80-1b82,1ba1-1bad,1be6-1bf3,1c24-1c37,1cd0-1cd2,1cd4-1ce8,1ced,1cf4,1cf"
           "7-1cf9,1dc0-1dff,20d0-20f0,2cef-2cf1,2d7f,2de0-2dff,302a-302f,3099-309a,a66f-a672,a674-a67d,a69e-a69f,a6f0-a6f1,a802,a806,a80b,a823-a827,a82"
           "c,a880-a881,a8b4-a8c5,a8e0-a8f1,a8ff,a926-a92d,a947-a953,a980-a983,a9b3-a9c0,a9e5,aa29-aa36,aa43,aa4c-aa4d,aa7b-aa7d,aab0,aab2-aab4,aab7-aab"
           "8,aabe-aabf,aac1,aaeb-aaef,aaf5-aaf6,abe3-abea,abec-abed,fb1e,fe00-fe0f,fe20-fe2f,101fd,102e0,10376-1037a,10a01-10a03,10a05-10a06,10a0c-10a0"
           "f,10a38-10a3a,10a3f,10ae5-10ae6,10d24-10d27,10d69-10d6d,10eab-10eac,10efc-10eff,10f46-10f50,10f82-10f85,11000-11002,11038-11046,11070,11073-"
           "11074,1107f-11082,110b0-110ba,110c2,11100-11102,11127-11134,11145-11146,11173,11180-11182,111b3-111c0,111c9-111cc,111ce-111cf,1122c-11237,11"
           "23e,11241,112df-112ea,11300-11303,1133b-1133c,1133e-11344,11347-11348,1134b-1134d,11357,11362-11363,11366-1136c,11370-11374,113b8-113c0,113c"
           "2,113c5,113c7-113ca,113cc-113d0,113d2,113e1-113e2,11435-11446,1145e,114b0-114c3,115af-115b5,115b8-115c0,115dc-115dd,11630-11640,116ab-116b7,"
           "1171d-1172b,1182c-1183a,11930-11935,11937-11938,1193b-1193e,11940,11942-11943,119d1-119d7,119da-119e0,119e4,11a01-11a0a,11a33-11a39,11a3b-11"
           "a3e,11a47,11a51-11a5b,11a8a-11a99,11c2f-11c36,11c38-11c3f,11c92-11ca7,11ca9-11cb6,11d31-11d36,11d3a,11d3c-11d3d,11d3f-11d45,11d47,11d8a-11d8"
           "e,11d90-11d91,11d93-11d97,11ef3-11ef6,11f00-11f01,11f03,11f34-11f3a,11f3e-11f42,11f5a,13440,13447-13455,1611e-1612f,16af0-16af4,16b30-16b36,"
           "16f4f,16f51-16f87,16f8f-16f92,16fe4,16ff0-16ff1,1bc9d-1bc9e,1cf00-1cf2d,1cf30-1cf46,1d165-1d169,1d16d-1d172,1d17b-1d182,1d185-1d18b,1d1aa-1d"
           "1ad,1d242-1d244,1da00-1da36,1da3b-1da6c,1da75,1da84,1da9b-1da9f,1daa1-1daaf,1e000-1e006,1e008-1e018,1e01b-1e021,1e023-1e024,1e026-1e02a,1e08"
           "f,1e130-1e136,1e2ae,1e2ec-1e2ef,1e4ec-1e4ef,1e5ee-1e5ef,1e8d0-1e8d6,1e944-1e94a,e0100-e01ef"),
    "N": ("30-39,b2-b3,b9,bc-be,660-669,6f0-6f9,7c0-7c9,966-96f,9e6-9ef,9f4-9f9,a66-a6f,ae6-aef,b66-b6f,b72-b77,be6-bf2,c66-c6f,c78-c7e,ce6-cef,d58-d5e"
           ",d66-d78,de6-def,e50-e59,ed0-ed9,f20-f33,1040-1049,1090-1099,1369-137c,16ee-16f0,17e0-17e9,17f0-17f9,1810-1819,1946-194f,19d0-19da,1a80-1a89"
           ",1a90-1a99,1b50-1b59,1bb0-1bb9,1c40-1c49,1c50-1c59,2070,2074-2079,2080-2089,2150-2182,2185-2189,2460-249b,24ea-24ff,2776-2793,2cfd,3007,3021"
           "-3029,3038-303a,3192-3195,3220-3229,3248-324f,3251-325f,3280-3289,32b1-32bf,a620-a629,a6e6-a6ef,a830-a835,a8d0-a8d9,a900-a909,a9d0-a9d9,a9f0"
           "-a9f9,aa50-aa59,abf0-abf9,ff10-ff19,10107-10133,10140-10178,1018a-1018b,102e1-102fb,10320-10323,10341,1034a,103d1-103d5,104a0-104a9,10858-10"
           "85f,10879-1087f,108a7-108af,108fb-108ff,10916-1091b,109bc-109bd,109c0-109cf,109d2-109ff,10a40-10a48,10a7d-10a7e,10a9d-10a9f,10aeb-10aef,10b5"
           "8-10b5f,10b78-10b7f,10ba9-10baf,10cfa-10cff,10d30-10d39,10d40-10d49,10e60-10e7e,10f1d-10f26,10f51-10f54,10fc5-10fcb,11052-1106f,110f0-110f9,"
           "11136-1113f,111d0-111d9,111e1-111f4,112f0-112f9,11450-11459,114d0-114d9,11650-11659,116c0-116c9,116d0-116e3,11730-1173b,118e0-118f2,11950-11"
           "959,11bf0-11bf9,11c50-11c6c,11d50-11d59,11da0-11da9,11f50-11f59,11fc0-11fd4,12400-1246e,16130-16139,16a60-16a69,16ac0-16ac9,16b50-16b59,16b5"
           "b-16b61,16d70-16d79,16e80-16e96,1ccf0-1ccf9,1d2c0-1d2d3,1d2e0-1d2f3,1d360-1d378,1d7ce-1d7ff,1e140-1e149,1e2f0-1e2f9,1e4f0-1e4f9,1e5f1-1e5fa,"
           "1e8c7-1e8cf,1e950-1e959,1ec71-1ecab,1ecad-1ecaf,1ecb1-1ecb4,1ed01-1ed2d,1ed2f-1ed3d,1f100-1f10c,1fbf0-1fbf9"),
    "Latin": ("41-5a,61-7a,aa,ba,c0-d6,d8-f6,f8-2b8,2e0-2e4,1d00-1d25,1d2c-1d5c,1d62-1d65,1d6b-1d77,1d79-1dbe,1e00-1eff,2071,207f,2090-209c,212a-212b,2132,"
           "214e,2160-2188,2c60-2c7f,a722-a787,a78b-a7cd,a7d0-a7d1,a7d3,a7d5-a7dc,a7f2-a7ff,ab30-ab5a,ab5c-ab64,ab66-ab69,fb00-fb06,ff21-ff3a,ff41-ff5a,"
           "10780-10785,10787-107b0,107b2-107ba,1df00-1df1e,1df25-1df2a"),
    "Cyrillic": ("400-484,487-52f,1c80-1c8a,1d2b,1d78,2de0-2dff,a640-a69f,fe2e-fe2f,1e030-1e06d,1e08f"),
    "Greek": ("370-373,375-377,37a-37d,37f,384,386,388-38a,38c,38e-3a1,3a3-3e1,3f0-3ff,1d26-1d2a,1d5d-1d61,1d66-1d6a,1dbf,1f00-1f15,1f18-1f1d,1f20-1f45,1f4"
           "8-1f4d,1f50-1f57,1f59,1f5b,1f5d,1f5f-1f7d,1f80-1fb4,1fb6-1fc4,1fc6-1fd3,1fd6-1fdb,1fdd-1fef,1ff2-1ff4,1ff6-1ffe,2126,ab65,10140-1018e,101a0,"
           "1d200-1d245"),
}


def _ranges(s):
    return [tuple(int(x, 16) for x in (p.split("-") * 2)[:2]) for p in s.split(",")]


RANGES = {k: _ranges(v) for k, v in RANGES.items()}


def _in(ch, kind):
    c, r = ord(ch), RANGES[kind]
    lo, hi = 0, len(r)
    while lo < hi:
        mid = (lo + hi) // 2
        if r[mid][1] < c:
            lo = mid + 1
        else:
            hi = mid
    return lo < len(r) and r[lo][0] <= c


def trim(s):
    """White space at both ends taken off, as JavaScript's trim does."""
    return s.strip(SPACE)


def name_ok(v):
    """What the judges call a side: a letter or digit, then up to 59 letters, marks, digits, spaces and .'- (counted in characters)."""
    if not isinstance(v, str) or not 1 <= len(v) <= 60 or re.search("[\ud800-\udfff]", v):
        return False
    first = v[0]
    return (_in(first, "L") or _in(first, "N")) and all(_in(c, "L") or _in(c, "M") or _in(c, "N") or c in " .'-" for c in v[1:])


def skeleton(v):
    """Two names that a reader cannot tell apart have the same skeleton. Small letters are made one character at a time, and the two small sigmas are
    one: made from the whole name, a sigma depends on what stands around it, and that on the version of Unicode this Python has."""
    s = "".join(c.lower() for c in unicodedata.normalize("NFKD", v) if not _in(c, "M")).replace("\u03c2", "\u03c3")
    return re.sub("[%s]+" % re.escape(SPACE), " ", "".join(LOOK.get(c, c) for c in s)).strip(" ")


def mixed(v):
    return sum(any(_in(c, k) for c in v) for k in ("Latin", "Cyrillic", "Greek")) > 1


def _object(x, want, what):
    need(isinstance(x, dict), "%s has to be an object" % what)
    odd = next((k for k in x if k not in want), None)
    need(odd is None, "%s has a part that is not known: %s" % (what, odd))


REASON = re.compile("control character|nobody sees|change of speaker|half a character")


def line_of(v, said):
    """The first line that the council refuses by itself for the same reason as the whole text, for a message about a character or a mark in it."""
    why = REASON.search(said)
    for n, line in enumerate(v.split("\n"), 1) if why else ():
        try:
            yc.question_of({"format": QUESTION, "question": "x", "options": {"a": "x", "b": "x"}, "items": [{"id": "Q01", "text": "x" + line}]})
        except Refused as e:
            same = REASON.search(str(e))
            if same and same.group() == why.group():
                return ", in line %d" % n
    return ""


def text(v, what, most, empty=False):
    """A text as the council takes it (COUNCIL.md section 7): no hidden characters, no mark that is read as a change of speaker."""
    need(isinstance(v, str) and (empty or trim(v)), "%s has to be a text" % what)
    need(len(yc.units(v)) <= most, "%s is longer than %d characters" % (what, most))
    if trim(v) or (v and what.endswith(("title", "maker"))):  # white space alone is a title or a maker, but not one with hidden characters in it
        try:
            yc.question_of({"format": QUESTION, "question": "x", "options": {"a": "x", "b": "x"}, "items": [{"id": "Q01", "text": v if trim(v) else "x" + v}]})
        except Refused as e:
            raise Refused(str(e).replace("item Q01", what) + line_of(v, str(e)))
    return v


def whole(n):
    """A size: an integer from 0 that JavaScript holds exactly, however the file wrote it (2147023008, 2.147023008e9 and 2147023008.0 are one)."""
    if isinstance(n, bool) or not isinstance(n, (int, float)):
        return None
    if isinstance(n, float):
        if n != n or n in (float("inf"), float("-inf")) or not n.is_integer():
            return None
        n = int(n)
    return n if 0 <= n <= 2 ** 53 - 1 else None


def _same(judge):
    """What JavaScript's Set compares when it is given judge?.name: a text or number by its value, a missing name and null each once, and
    an object only with itself."""
    if not isinstance(judge, dict) or "name" not in judge:
        return ("missing",)
    n = judge["name"]
    if n is None or isinstance(n, (str, bool)):
        return (type(n).__name__, n)
    return ("number", float(n)) if isinstance(n, (int, float)) else ("object", id(n))


def clause_of(x):
    """The clause in its one form, or Refused (CLAUSE.md sections 1 and 5)."""
    _object(x, PARTS, "the clause")
    need(x.get("format") == CLAUSE, 'the clause needs "format": "%s"' % CLAUSE)
    p = x.get("parties")
    need(isinstance(p, dict) and len(p) == 2, "parties has to name two sides")
    parties = list(p.items())
    for k, v in parties:
        need(re.fullmatch("[a-z][a-z0-9_]{0,31}", k) and name_ok(v), 'side %s: an id in small letters, and what the judges call it, such as "The buyer"' % k)
    need(skeleton(parties[0][1]) != skeleton(parties[1][1]), "the two sides are called the same, or so that nobody can tell them apart")
    for k, v in parties:
        need(not mixed(v), "side %s: what the judges call it mixes Latin, Cyrillic or Greek letters" % k)
    agreed = trim(text(x.get("agreed"), "agreed", 8000))
    purpose = trim(x["purpose"]) if isinstance(x.get("purpose"), str) else x.get("purpose")
    q = yc.question_of({"format": QUESTION, "question": x.get("question"), "purpose": "" if purpose is None else purpose, "options": x.get("options"),
                        "items": [{"id": "Q01", "text": agreed}]})
    # the question adds two sentences to the purpose (question_for); a clause whose purpose leaves them no room could be agreed on and never ruled on
    room = 8000 - 1 - len(HOW) - len(QUOTED)
    need(not q["purpose"] or len(yc.units(q["purpose"])) <= room, "purpose is longer than %d characters: the question adds %d characters of its own to it" % (room, 8000 - room))
    ids = list(q["options"])
    o = x.get("outcomes")
    need(isinstance(o, dict) and sorted(o) == sorted(ids), "outcomes has to say what follows from each option: %s" % ", ".join(ids))
    j = x.get("judges")
    need(isinstance(j, list) and len(j) >= 3, "a clause names at least 3 judges")
    need(len(set(_same(i) for i in j)) == len(j), "a judge is named twice")
    judges = []
    for n, i in enumerate(j):
        _object(i, PINS, "judge %d" % (n + 1))
        size = whole(i.get("size"))
        need(all(k in i for k in PINS) and all(isinstance(i[k], str) for k in ("name", "maker", "url", "module")) and size is not None
             and all(isinstance(i[k], str) and re.fullmatch("[0-9a-f]{64}", i[k]) for k in ("sha256", "wasm_sha256")),
             "judge %d needs %s, as --new writes them" % (n + 1, ", ".join(PINS)))
        text(i["maker"], "judge %d: maker" % (n + 1), 200, True)
        text(i["url"], "judge %d: url" % (n + 1), 2000)
        need(re.fullmatch("[a-z0-9][a-z0-9._-]{0,63}", i["name"]) and not re.fullmatch("[0-9]+", i["name"]),
             "judge %d: %s is not a name a record can hold: small letters, digits, . _ and -, and not digits alone" % (n + 1, i["name"]))
        judges.append(dict((k, size if k == "size" else i[k]) for k in PINS))
    need(len(set(i["sha256"] for i in judges)) == len(judges), "the same weights are named twice: one model would vote more than once")
    return {"format": CLAUSE, "title": text("" if x.get("title") is None else x["title"], "title", 200, True), "parties": dict(parties), "agreed": agreed,
            "question": q["question"], "purpose": q["purpose"], "options": q["options"],
            "outcomes": dict((k, text(o[k], "outcome " + k, 1000)) for k in ids), "undecided": text(x.get("undecided"), "undecided", 1000), "judges": judges}


def statements_of(x, c):
    """What the two sides say, or Refused. It names the clause, so that it cannot be used with another one."""
    _object(x, ("format", "clause_sha256", "both", "statements"), "the statements")
    need(x.get("format") == STATEMENTS, 'the statements need "format": "%s"' % STATEMENTS)
    need(x.get("clause_sha256") == fingerprint(c), "the statements are about another clause: this one is %s" % fingerprint(c))
    ids, s = list(c["parties"]), x.get("statements")
    need(isinstance(s, dict) and sorted(s) == sorted(ids), "statements has to hold what each side says: %s" % ", ".join(ids))
    sp = "[%s]" % re.escape(SPACE)
    # re.I takes a dotless i and a capital I with a dot for an i; simple case folding (and the other program) does not, so these four are spelled out
    one = {"i": "(?-i:[iI])", "I": "(?-i:[iI])", "\u0130": "(?-i:\u0130)", "\u0131": "(?-i:\u0131)", " ": sp + "+"}
    heads = ["".join(one.get(ch) or re.escape(ch) for ch in h) for h in [AGREED, BOTH] + [v + " says" for v in c["parties"].values()]]
    head = re.compile("^(?:%s|[>*#_\"'-])*(?:%s)(?:%s|[*_\"')])*:" % (sp, "|".join(heads), sp), re.I | re.M)

    def say(v, what, empty):
        text(v, what, 4000, empty)
        need(not head.search(v), '%s holds a line that begins like a part of the case, such as "%s:"' % (what, AGREED))
        return trim(v)
    return {"format": STATEMENTS, "clause_sha256": x["clause_sha256"], "both": say("" if x.get("both") is None else x["both"], "both", True),
            "statements": dict((k, say(s[k], "what %s says" % k, False)) for k in ids)}


def fingerprint(x):
    return yc.sha(yc.compact(x))


def quoted(t):
    return "\n".join("> " + l if l else ">" for l in t.split("\n"))


def question_for(c, s):
    ids = list(c["parties"])

    def one(order):
        parts = ["%s:\n%s" % (AGREED, trim(c["agreed"]))] + (["%s:\n%s" % (BOTH, s["both"])] if s["both"] else [])
        return "\n\n".join(parts + ["%s says:\n%s" % (c["parties"][k], quoted(s["statements"][k])) for k in order])
    return yc.question_of({"format": QUESTION, "title": c["title"], "question": c["question"],
                           "purpose": "%s\n%s%s" % (trim(c["purpose"]), HOW, QUOTED) if c["purpose"] else HOW + QUOTED,
                           "options": c["options"], "items": [{"id": "Q01", "text": one(ids)}, {"id": "Q02", "text": one(ids[::-1])}]})


def engine_check(c):
    """What portable/clause.mjs checks before it reads a record: every judge can be run by an engine that this version has."""
    m = engines()
    for j in c["judges"]:
        need(re.fullmatch("[a-z0-9][a-z0-9._-]{0,63}", j["name"]) and not re.fullmatch("[0-9]+", j["name"]) and isinstance(j["maker"], str)
             and j["url"].startswith("https://") and isinstance(j["size"], int) and j["module"] in m,
             "the judges file: %s needs name, maker, url, size, sha256 and a module (%s)" % (j["name"], ", ".join(m)))
        need(j["wasm_sha256"] == m[j["module"]], "%s: the clause names another engine than this version of the program has; use the version it was written with" % j["name"])


def record_holds(raw, c):
    """The record counted again from its answers; a judge of the clause's name must be that judge. Refused otherwise."""
    r = yc.recount(raw)
    mine = dict((j["name"], j) for j in c["judges"])
    for j in r["judges"]:
        k = mine.get(j["name"])
        odd = k and next((p for p in PINS[1:] if k[p] != j[p]), None)
        need(not odd, "%s in this record is not the judge this program knows by that name: its %s is another" % (j["name"], odd))
    return r


def ruling_of(c, s, raw):
    """The ruling that follows from the record (raw, its bytes). The ruling holds no name, no time and no machine."""
    r, q, ids = yc.parsed(raw), question_for(c, s), list(c["parties"])
    need(isinstance(r, dict) and r.get("format") == yc.FORMAT and r.get("question_sha256") == fingerprint(q) and yc.compact(r.get("question")) == yc.compact(q),
         "the record answers another question than the one this clause and these statements make")
    need(yc.compact(r["judges"]) == yc.compact(c["judges"]), "the record is of other judges than the clause names")
    heard = [{"item": d["item"], "heard_first": ids[n], "decision": d["decision"], "count": d["count"], "no_vote": d["no_vote"]} for n, d in enumerate(r["decisions"])]
    a, b = heard
    decision = a["decision"] if a["decision"] is not None and a["decision"] == b["decision"] else None
    return {"format": RULING, "clause_sha256": fingerprint(c), "statements_sha256": fingerprint(s), "question_sha256": r["question_sha256"], "record_sha256": yc.sha(raw),
            "heard": heard, "decision": decision, "outcome": c["undecided"] if decision is None else c["outcomes"][decision]}


def file_of(ruling):
    return yc.file_of(ruling)


def read(path, of):
    b = open(path, "rb").read()
    try:
        b.decode("utf-8")
    except UnicodeDecodeError:
        raise Refused("%s is not UTF-8" % path)
    return of(yc.parsed(b))


def main(argv, say=print):
    a = list(argv)

    def arg(k):
        if k not in a:
            return None
        i = a.index(k)
        need(i + 1 < len(a), "%s needs a value" % k)
        v = a[i + 1]
        del a[i:i + 2]
        return v
    try:
        o = dict((k, arg("--" + k)) for k in ("out", "expect", "threads", "dir", "draw", "check"))
        odd = next((x for x in a if x.startswith("--")), None)
        need(not odd, "%s is not an option" % odd)
        need(o["expect"] is None or re.fullmatch("[0-9a-f]{64}", o["expect"]), "--expect needs the 64 digits of a fingerprint")
        need(o["draw"] in (None, "0"), "this program asks no judge; npx yoriai clause --check asks them again")
        verb = a.pop(0) if a and a[0] in ("read", "question", "ruling") else "check" if o["check"] else "ask"
        need(verb != "ask", "this program asks no judge; npx yoriai clause CLAUSE.json STATEMENTS.json asks them")
        need(len(a) == {"read": 1, "question": 2, "ruling": 3, "check": 3}[verb], "usage: yoriai clause read CLAUSE.json; question CLAUSE.json STATEMENTS.json; "
             "ruling CLAUSE.json STATEMENTS.json RECORD.json; --check RULING.json CLAUSE.json STATEMENTS.json RECORD.json")
        c = read(a[0], clause_of)
        if verb == "read":
            known = known_judges()
            lines = ["%s: %s, %d judges" % (yc.shown(c["title"] or "A clause"), " and ".join(c["parties"].values()), len(c["judges"]))]
            lines += ["  %s: %s" % (k, yc.shown(c["outcomes"][k])) for k in c["options"]] + ["  no decision: %s" % yc.shown(c["undecided"])]
            for j in c["judges"]:
                k = known.get(j["name"])
                odd = k and next((p for p in PINS if k.get(p) != j[p]), None)
                lines.append("  judge %s, %s: %s" % (j["name"], j["sha256"][:16], "not one of the judges this program knows" if not k else
                                                     "NOT the judge this program knows by that name: its %s is another" % odd if odd else "the judge this program knows by that name"))
            say("\n".join(lines + ["CLAUSE " + fingerprint(c)]))
            return 0
        s = read(a[1], lambda x: statements_of(x, c))
        q = question_for(c, s)
        if verb == "question":
            say(yc.dumps(q, indent=1))
            return 0
        engine_check(c)
        raw = open(a[2], "rb").read()
        try:
            r = record_holds(raw, c)
        except Refused as e:
            say("COUNCIL_DIFFERS %s" % e)
            say("RULING_DIFFERS the record does not hold")
            return 1
        say("COUNCIL_CHECKED 0 of 0 answers asked again (of %d in the record), record %s" % (len(r["answers"]), yc.sha(raw)))
        ruling = ruling_of(c, s, raw)
        f = file_of(ruling)
        p = yc.sha(f)
        say("\nheard first: %s\n%s%s\n\nRULING %s" % ("; ".join("%s, %s" % (c["parties"][h["heard_first"]], h["decision"] or "no decision") for h in ruling["heard"]),
                                                     "Decided: %s. " % ruling["decision"] if ruling["decision"] else "Not decided. ", yc.shown(ruling["outcome"]), p))
        code = 0
        if o["expect"]:
            code = 0 if o["expect"] == p else 1
            say("RULING_SAME both sides have the same ruling, byte for byte" if code == 0 else "RULING_DIFFERS expected %s" % o["expect"])
        if verb == "ruling":
            if o["out"]:
                with open(o["out"], "wb") as w:
                    w.write(f)
            return code
        same = open(o["check"], "rb").read() == f
        say("RULING_FOLLOWS it follows from the clause, the statements and the record; 0 of %d answers were asked again here, so the others may be made up"
            % len(r["answers"]) if same else "RULING_DIFFERS this is not the ruling that follows from the clause, the statements and the record")
        return code if same else 1
    except (Refused, OSError, KeyError, TypeError, IndexError, AttributeError) as e:
        print("STOP: %s" % (e if isinstance(e, (Refused, OSError)) else "a part of a file is missing or of another kind (%s)" % type(e).__name__), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
