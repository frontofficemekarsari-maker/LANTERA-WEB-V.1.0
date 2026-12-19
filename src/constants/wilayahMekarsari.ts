export interface WilayahOfficial {
  kodeWilayah: string;
  role: 'RW' | 'RT';
  rw: string; // 3-digit padded, e.g. '001'
  rt?: string; // 3-digit padded, e.g. '001'
  nama: string;
  noHp: string;
  jabatan: string;
}

// 5 Lingkungan resmi Kelurahan Mekarsari, Kecamatan Banjar, Kota Banjar
export const RW_BY_LINGKUNGAN: Record<string, string[]> = {
  'Cimenyan I': ['001', '002', '003', '004', '005'],
  'Cimenyan II': ['006', '007', '008', '009', '010'],
  Sukarame: ['011', '012', '013', '014', '025'],
  'Sumanding Wetan': ['015', '016', '017', '022', '023', '024'],
  'Sumanding Kulon': ['018', '019', '020', '021'],
};

export const LINGKUNGAN_OPTIONS = Object.keys(RW_BY_LINGKUNGAN);

export const LINGKUNGAN_BY_RW: Record<string, string> = Object.entries(RW_BY_LINGKUNGAN).reduce(
  (acc, [lingkungan, rws]) => {
    for (const rw of rws) {
      acc[rw] = lingkungan;
    }
    return acc;
  },
  {} as Record<string, string>
);

export function getRwOptionsForLingkungan(lingkungan: string): string[] {
  return RW_BY_LINGKUNGAN[lingkungan] || RW_OPTIONS;
}

export function getLingkunganForRw(rw: string): string {
  const normalizedRw = rw.padStart(3, '0');
  return LINGKUNGAN_BY_RW[normalizedRw] || LINGKUNGAN_OPTIONS[0];
}

// Jumlah RT per masing-masing RW (total: 99 RT di 25 RW)
export const RT_COUNT_BY_RW: Record<string, number> = {
  '001': 4,
  '002': 4,
  '003': 4,
  '004': 3,
  '005': 5,
  '006': 4,
  '007': 5,
  '008': 5,
  '009': 3,
  '010': 4,
  '011': 6,
  '012': 6,
  '013': 4,
  '014': 5,
  '015': 3,
  '016': 3,
  '017': 3,
  '018': 4,
  '019': 4,
  '020': 4,
  '021': 4,
  '022': 3,
  '023': 2,
  '024': 3,
  '025': 4,
};

export const RW_OPTIONS = Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(3, '0'));
export const RT_OPTIONS = Array.from({ length: 6 }, (_, i) => String(i + 1).padStart(3, '0'));

export function getRtOptionsForRw(rw: string): string[] {
  const normalizedRw = rw.padStart(3, '0');
  const count = RT_COUNT_BY_RW[normalizedRw] || 4;
  return Array.from({ length: count }, (_, i) => String(i + 1).padStart(3, '0'));
}

export const WILAYAH_DIRECTORY: WilayahOfficial[] = [
  // 25 KETUA RW
  { kodeWilayah: 'RW01', role: 'RW', rw: '001', nama: 'CICIH SUWIARTI, SE', noHp: '', jabatan: 'KETUA RW. 01' },
  { kodeWilayah: 'RW02', role: 'RW', rw: '002', nama: 'UNDANG YUHANA', noHp: '082260187310', jabatan: 'KETUA RW. 02' },
  { kodeWilayah: 'RW03', role: 'RW', rw: '003', nama: 'UJANG SUPARDI', noHp: '08121412645', jabatan: 'KETUA RW. 03' },
  { kodeWilayah: 'RW04', role: 'RW', rw: '004', nama: 'HERI HERDIANA', noHp: '081320486245', jabatan: 'KETUA RW. 04' },
  { kodeWilayah: 'RW05', role: 'RW', rw: '005', nama: 'ASEP HIDAYAT, MM', noHp: '081320694433', jabatan: 'KETUA RW. 05' },
  { kodeWilayah: 'RW06', role: 'RW', rw: '006', nama: 'YOSEP MARDIANTO ASSYARI', noHp: '081220302772', jabatan: 'KETUA RW. 06' },
  { kodeWilayah: 'RW07', role: 'RW', rw: '007', nama: 'TATI MULYATI', noHp: '081222089836', jabatan: 'KETUA RW. 07' },
  { kodeWilayah: 'RW08', role: 'RW', rw: '008', nama: 'SAYID', noHp: '087842327107', jabatan: 'KETUA RW. 08' },
  { kodeWilayah: 'RW09', role: 'RW', rw: '009', nama: 'NY. LILIS', noHp: '', jabatan: 'KETUA RW. 09' },
  { kodeWilayah: 'RW10', role: 'RW', rw: '010', nama: 'NURHOLIS MUIZ', noHp: '082130753656', jabatan: 'KETUA RW. 10' },
  { kodeWilayah: 'RW11', role: 'RW', rw: '011', nama: 'DEDE SURYANA, S.IP', noHp: '081122331971', jabatan: 'KETUA RW. 11' },
  { kodeWilayah: 'RW12', role: 'RW', rw: '012', nama: 'D. SUBROTO', noHp: '082118741091', jabatan: 'KETUA RW. 12' },
  { kodeWilayah: 'RW13', role: 'RW', rw: '013', nama: 'NY. ELIS HODIJAH', noHp: '081312944800', jabatan: 'KETUA RW. 13' },
  { kodeWilayah: 'RW14', role: 'RW', rw: '014', nama: 'SUSI SUSILAWATI', noHp: '082120495926', jabatan: 'KETUA RW. 14' },
  { kodeWilayah: 'RW15', role: 'RW', rw: '015', nama: 'LINA NAWANGSIH', noHp: '082317169982', jabatan: 'KETUA RW. 15' },
  { kodeWilayah: 'RW16', role: 'RW', rw: '016', nama: 'ENDANG UHENDI', noHp: '085700605652', jabatan: 'KETUA RW. 16' },
  { kodeWilayah: 'RW17', role: 'RW', rw: '017', nama: 'DADANG SUKANDI', noHp: '082260271669', jabatan: 'KETUA RW. 17' },
  { kodeWilayah: 'RW18', role: 'RW', rw: '018', nama: 'SAIFUDIN ABDUL KOHAR', noHp: '085224665225', jabatan: 'KETUA RW. 18' },
  { kodeWilayah: 'RW19', role: 'RW', rw: '019', nama: 'DEDI KURNIAWAN, SH', noHp: '085962869434', jabatan: 'KETUA RW. 19' },
  { kodeWilayah: 'RW20', role: 'RW', rw: '020', nama: 'DIKY NURGUNADI', noHp: '082299192566', jabatan: 'KETUA RW. 20' },
  { kodeWilayah: 'RW21', role: 'RW', rw: '021', nama: 'RIO ERYANTO', noHp: '082129837936', jabatan: 'KETUA RW. 21' },
  { kodeWilayah: 'RW22', role: 'RW', rw: '022', nama: 'ELAN SUHERLAN', noHp: '081321647164', jabatan: 'KETUA RW. 22' },
  { kodeWilayah: 'RW23', role: 'RW', rw: '023', nama: 'ASEP HARIANA', noHp: '', jabatan: 'KETUA RW. 23' },
  { kodeWilayah: 'RW24', role: 'RW', rw: '024', nama: 'ASEP ANTON HERDIANSAH', noHp: '', jabatan: 'KETUA RW. 24' },
  { kodeWilayah: 'RW25', role: 'RW', rw: '025', nama: 'OMAN SUDIRMAN', noHp: '081222940217', jabatan: 'KETUA RW. 25' },

  // 99 KETUA RT
  { kodeWilayah: 'RW01-RT01', role: 'RT', rw: '001', rt: '001', nama: 'ROMY SUGANDA', noHp: '', jabatan: 'KETUA RT. 01/01' },
  { kodeWilayah: 'RW01-RT02', role: 'RT', rw: '001', rt: '002', nama: 'YANA SURYANA', noHp: '085223133025', jabatan: 'KETUA RT. 02/01' },
  { kodeWilayah: 'RW01-RT03', role: 'RT', rw: '001', rt: '003', nama: 'NENI ROHAENI', noHp: '085323001003', jabatan: 'KETUA RT. 03/01' },
  { kodeWilayah: 'RW01-RT04', role: 'RT', rw: '001', rt: '004', nama: 'DODI SUPRIADI', noHp: '081546963938', jabatan: 'KETUA RT. 04/01' },

  { kodeWilayah: 'RW02-RT01', role: 'RT', rw: '002', rt: '001', nama: 'TATANG SURYANA', noHp: '085323096100', jabatan: 'KETUA RT. 01/02' },
  { kodeWilayah: 'RW02-RT02', role: 'RT', rw: '002', rt: '002', nama: 'MARYONO', noHp: '082321611741', jabatan: 'KETUA RT. 02/02' },
  { kodeWilayah: 'RW02-RT03', role: 'RT', rw: '002', rt: '003', nama: 'ASEP MUSTARAM', noHp: '082117705591', jabatan: 'KETUA RT. 03/02' },
  { kodeWilayah: 'RW02-RT04', role: 'RT', rw: '002', rt: '004', nama: 'ZAPRIADI', noHp: '085223928240', jabatan: 'KETUA RT. 04/02' },

  { kodeWilayah: 'RW03-RT01', role: 'RT', rw: '003', rt: '001', nama: 'LILI SUHERLI', noHp: '', jabatan: 'KETUA RT. 01/03' },
  { kodeWilayah: 'RW03-RT02', role: 'RT', rw: '003', rt: '002', nama: 'H. SUKARAHARJA', noHp: '081222979000', jabatan: 'KETUA RT. 02/03' },
  { kodeWilayah: 'RW03-RT03', role: 'RT', rw: '003', rt: '003', nama: 'NY. EMIYANA', noHp: '', jabatan: 'KETUA RT. 03/03' },
  { kodeWilayah: 'RW03-RT04', role: 'RT', rw: '003', rt: '004', nama: 'IVAN NUGRAHA', noHp: '08933564372', jabatan: 'KETUA RT. 04/03' },

  { kodeWilayah: 'RW04-RT01', role: 'RT', rw: '004', rt: '001', nama: 'IRMAN FIRMANSYAH', noHp: '081383456155', jabatan: 'KETUA RT. 01/04' },
  { kodeWilayah: 'RW04-RT02', role: 'RT', rw: '004', rt: '002', nama: 'LIA SOLIAH', noHp: '081322557954', jabatan: 'KETUA RT. 02/04' },
  { kodeWilayah: 'RW04-RT03', role: 'RT', rw: '004', rt: '003', nama: 'II HABIBAH', noHp: '085701542292', jabatan: 'KETUA RT. 03/04' },

  { kodeWilayah: 'RW05-RT01', role: 'RT', rw: '005', rt: '001', nama: 'NY. YATI KUSMAYATI', noHp: '085315761717', jabatan: 'KETUA RT. 01/05' },
  { kodeWilayah: 'RW05-RT02', role: 'RT', rw: '005', rt: '002', nama: 'NOVIANTI, S.IP', noHp: '', jabatan: 'KETUA RT. 02/05' },
  { kodeWilayah: 'RW05-RT03', role: 'RT', rw: '005', rt: '003', nama: 'DODI RISNANDAR', noHp: '082299192837', jabatan: 'KETUA RT. 03/05' },
  { kodeWilayah: 'RW05-RT04', role: 'RT', rw: '005', rt: '004', nama: 'SAEP SUDRAJAT', noHp: '085950313469', jabatan: 'KETUA RT. 04/05' },
  { kodeWilayah: 'RW05-RT05', role: 'RT', rw: '005', rt: '005', nama: 'YAYAT HIDAYAT', noHp: '087880310363', jabatan: 'KETUA RT. 05/05' },

  { kodeWilayah: 'RW06-RT01', role: 'RT', rw: '006', rt: '001', nama: 'DIDI HERDIANA', noHp: '', jabatan: 'KETUA RT. 01/06' },
  { kodeWilayah: 'RW06-RT02', role: 'RT', rw: '006', rt: '002', nama: 'SUDIRRO DWI SANTOSO', noHp: '087773765630', jabatan: 'KETUA RT. 02/06' },
  { kodeWilayah: 'RW06-RT03', role: 'RT', rw: '006', rt: '003', nama: 'AWANG DARMAWAN', noHp: '08522700899', jabatan: 'KETUA RT. 03/06' },
  { kodeWilayah: 'RW06-RT04', role: 'RT', rw: '006', rt: '004', nama: 'DANI KUSWANDA', noHp: '082298518129', jabatan: 'KETUA RT. 04/06' },

  { kodeWilayah: 'RW07-RT01', role: 'RT', rw: '007', rt: '001', nama: 'ASEP SURYAMAN', noHp: '087817863591', jabatan: 'KETUA RT. 01/07' },
  { kodeWilayah: 'RW07-RT02', role: 'RT', rw: '007', rt: '002', nama: 'HARI SUSANTO', noHp: '', jabatan: 'KETUA RT. 02/07' },
  { kodeWilayah: 'RW07-RT03', role: 'RT', rw: '007', rt: '003', nama: 'SUTARNO HADISISWOYO', noHp: '', jabatan: 'KETUA RT. 03/07' },
  { kodeWilayah: 'RW07-RT04', role: 'RT', rw: '007', rt: '004', nama: 'IRSAD MAULANA', noHp: '0895370192213', jabatan: 'KETUA RT. 04/07' },
  { kodeWilayah: 'RW07-RT05', role: 'RT', rw: '007', rt: '005', nama: 'ANJAR MAULANA', noHp: '082116333242', jabatan: 'KETUA RT. 05/07' },

  { kodeWilayah: 'RW08-RT01', role: 'RT', rw: '008', rt: '001', nama: 'NANA SUPRIATNA', noHp: '085942142229', jabatan: 'KETUA RT. 01/08' },
  { kodeWilayah: 'RW08-RT02', role: 'RT', rw: '008', rt: '002', nama: 'YUSUP SUPANDI', noHp: '082319885889', jabatan: 'KETUA RT. 02/08' },
  { kodeWilayah: 'RW08-RT03', role: 'RT', rw: '008', rt: '003', nama: 'MAMAN SUWARMAN', noHp: '085223248998', jabatan: 'KETUA RT. 03/08' },
  { kodeWilayah: 'RW08-RT04', role: 'RT', rw: '008', rt: '004', nama: 'AGUS RACMAT DIANTO', noHp: '', jabatan: 'KETUA RT. 04/08' },
  { kodeWilayah: 'RW08-RT05', role: 'RT', rw: '008', rt: '005', nama: 'HERMAWAN', noHp: '085223617619', jabatan: 'KETUA RT. 05/08' },

  { kodeWilayah: 'RW09-RT01', role: 'RT', rw: '009', rt: '001', nama: 'IDIR PATAH', noHp: '0895361068769', jabatan: 'KETUA RT. 01/09' },
  { kodeWilayah: 'RW09-RT02', role: 'RT', rw: '009', rt: '002', nama: 'NY. LINA TRISLINAWATI', noHp: '082119579556', jabatan: 'KETUA RT. 02/09' },
  { kodeWilayah: 'RW09-RT03', role: 'RT', rw: '009', rt: '003', nama: 'NY. ETI ROHMAWATI', noHp: '088218254367', jabatan: 'KETUA RT. 03/09' },

  { kodeWilayah: 'RW10-RT01', role: 'RT', rw: '010', rt: '001', nama: 'AEP SAEPUDIN', noHp: '', jabatan: 'KETUA RT. 01/10' },
  { kodeWilayah: 'RW10-RT02', role: 'RT', rw: '010', rt: '002', nama: 'IMAN NURAHMAT', noHp: '', jabatan: 'KETUA RT. 02/10' },
  { kodeWilayah: 'RW10-RT03', role: 'RT', rw: '010', rt: '003', nama: 'HESTY ROHAYATI', noHp: '085323686590', jabatan: 'KETUA RT. 03/10' },
  { kodeWilayah: 'RW10-RT04', role: 'RT', rw: '010', rt: '004', nama: 'UUS RUSMAYA', noHp: '', jabatan: 'KETUA RT. 04/10' },

  { kodeWilayah: 'RW11-RT01', role: 'RT', rw: '011', rt: '001', nama: 'OOM PURNOMO', noHp: '', jabatan: 'KETUA RT. 01/11' },
  { kodeWilayah: 'RW11-RT02', role: 'RT', rw: '011', rt: '002', nama: 'TURSITI SUNDARI, SH', noHp: '081381656072', jabatan: 'KETUA RT. 02/11' },
  { kodeWilayah: 'RW11-RT03', role: 'RT', rw: '011', rt: '003', nama: 'WAWAN SUHERWAN', noHp: '', jabatan: 'KETUA RT. 03/11' },
  { kodeWilayah: 'RW11-RT04', role: 'RT', rw: '011', rt: '004', nama: 'UJANG SUHADA', noHp: '', jabatan: 'KETUA RT. 04/11' },
  { kodeWilayah: 'RW11-RT05', role: 'RT', rw: '011', rt: '005', nama: 'SYARIP MAULANA', noHp: '081220573072', jabatan: 'KETUA RT. 05/11' },
  { kodeWilayah: 'RW11-RT06', role: 'RT', rw: '011', rt: '006', nama: 'AGUS SOLEH', noHp: '085285082539', jabatan: 'KETUA RT. 06/11' },

  { kodeWilayah: 'RW12-RT01', role: 'RT', rw: '012', rt: '001', nama: 'PARULIAN MANURUNG', noHp: '', jabatan: 'KETUA RT. 01/12' },
  { kodeWilayah: 'RW12-RT02', role: 'RT', rw: '012', rt: '002', nama: 'ENDANG TARSIDI', noHp: '081221640861', jabatan: 'KETUA RT. 02/12' },
  { kodeWilayah: 'RW12-RT03', role: 'RT', rw: '012', rt: '003', nama: 'NY. SUSI SUGIARTI', noHp: '', jabatan: 'KETUA RT. 03/12' },
  { kodeWilayah: 'RW12-RT04', role: 'RT', rw: '012', rt: '004', nama: 'LALAN SUPARLAN, SE', noHp: '', jabatan: 'KETUA RT. 04/12' },
  { kodeWilayah: 'RW12-RT05', role: 'RT', rw: '012', rt: '005', nama: 'ENI SUHERNI', noHp: '085314456120', jabatan: 'KETUA RT. 05/12' },
  { kodeWilayah: 'RW12-RT06', role: 'RT', rw: '012', rt: '006', nama: 'NIA KURNIAWAN', noHp: '', jabatan: 'KETUA RT. 06/12' },

  { kodeWilayah: 'RW13-RT01', role: 'RT', rw: '013', rt: '001', nama: 'NY. ROSITA', noHp: '', jabatan: 'KETUA RT. 01/13' },
  { kodeWilayah: 'RW13-RT02', role: 'RT', rw: '013', rt: '002', nama: 'INA LUSIANA', noHp: '082120317303', jabatan: 'KETUA RT. 02/13' },
  { kodeWilayah: 'RW13-RT03', role: 'RT', rw: '013', rt: '003', nama: 'HENDI', noHp: '', jabatan: 'KETUA RT. 03/13' },
  { kodeWilayah: 'RW13-RT04', role: 'RT', rw: '013', rt: '004', nama: 'NY. UNING', noHp: '', jabatan: 'KETUA RT. 04/13' },

  { kodeWilayah: 'RW14-RT01', role: 'RT', rw: '014', rt: '001', nama: 'KARSO', noHp: '', jabatan: 'KETUA RT. 01/14' },
  { kodeWilayah: 'RW14-RT02', role: 'RT', rw: '014', rt: '002', nama: 'IKIN SUGIARTO', noHp: '', jabatan: 'KETUA RT. 02/14' },
  { kodeWilayah: 'RW14-RT03', role: 'RT', rw: '014', rt: '003', nama: 'ACEP IWAN', noHp: '081324617784', jabatan: 'KETUA RT. 03/14' },
  { kodeWilayah: 'RW14-RT04', role: 'RT', rw: '014', rt: '004', nama: 'UKAENAH', noHp: '082217188283', jabatan: 'KETUA RT. 04/14' },
  { kodeWilayah: 'RW14-RT05', role: 'RT', rw: '014', rt: '005', nama: 'HERI SURYAMAN', noHp: '', jabatan: 'KETUA RT. 05/14' },

  { kodeWilayah: 'RW15-RT01', role: 'RT', rw: '015', rt: '001', nama: 'REDI ROHMAYADI', noHp: '', jabatan: 'KETUA RT. 01/15' },
  { kodeWilayah: 'RW15-RT02', role: 'RT', rw: '015', rt: '002', nama: 'BUDIYANTO', noHp: '', jabatan: 'KETUA RT. 02/15' },
  { kodeWilayah: 'RW15-RT03', role: 'RT', rw: '015', rt: '003', nama: 'RAHMAN RAMDANI', noHp: '081223323292', jabatan: 'KETUA RT. 03/15' },

  { kodeWilayah: 'RW16-RT01', role: 'RT', rw: '016', rt: '001', nama: 'ASEP SURYANA KUSNADI, A.Ma. Pd', noHp: '082116947595', jabatan: 'KETUA RT. 01/16' },
  { kodeWilayah: 'RW16-RT02', role: 'RT', rw: '016', rt: '002', nama: 'JAJA SARIA', noHp: '085188249967', jabatan: 'KETUA RT. 02/16' },
  { kodeWilayah: 'RW16-RT03', role: 'RT', rw: '016', rt: '003', nama: 'AR-AR SUGIHARTO', noHp: '', jabatan: 'KETUA RT. 03/16' },

  { kodeWilayah: 'RW17-RT01', role: 'RT', rw: '017', rt: '001', nama: 'DIAN KUSDIAN', noHp: '', jabatan: 'KETUA RT. 01/17' },
  { kodeWilayah: 'RW17-RT02', role: 'RT', rw: '017', rt: '002', nama: 'UJANG SUHERMAN', noHp: '', jabatan: 'KETUA RT. 02/17' },
  { kodeWilayah: 'RW17-RT03', role: 'RT', rw: '017', rt: '003', nama: 'JAMALUDIN', noHp: '082295086162', jabatan: 'KETUA RT. 03/17' },

  { kodeWilayah: 'RW18-RT01', role: 'RT', rw: '018', rt: '001', nama: 'YAYA SURYA', noHp: '081313858742', jabatan: 'KETUA RT. 01/18' },
  { kodeWilayah: 'RW18-RT02', role: 'RT', rw: '018', rt: '002', nama: 'NY. SUSI', noHp: '', jabatan: 'KETUA RT. 02/18' },
  { kodeWilayah: 'RW18-RT03', role: 'RT', rw: '018', rt: '003', nama: 'RAHMAT KURNIA', noHp: '082260023273', jabatan: 'KETUA RT. 03/18' },
  { kodeWilayah: 'RW18-RT04', role: 'RT', rw: '018', rt: '004', nama: 'DEDE SAHRODIN', noHp: '082318179558', jabatan: 'KETUA RT. 04/18' },

  { kodeWilayah: 'RW19-RT01', role: 'RT', rw: '019', rt: '001', nama: 'UYUN', noHp: '081461220860', jabatan: 'KETUA RT. 01/19' },
  { kodeWilayah: 'RW19-RT02', role: 'RT', rw: '019', rt: '002', nama: 'BUDI HERDIANTO', noHp: '085294031377', jabatan: 'KETUA RT. 02/19' },
  { kodeWilayah: 'RW19-RT03', role: 'RT', rw: '019', rt: '003', nama: 'TOTO HIMAWAN SUANTO', noHp: '', jabatan: 'KETUA RT. 03/19' },
  { kodeWilayah: 'RW19-RT04', role: 'RT', rw: '019', rt: '004', nama: 'ENDI ROHAENDI', noHp: '081222405003', jabatan: 'KETUA RT. 04/19' },

  { kodeWilayah: 'RW20-RT01', role: 'RT', rw: '020', rt: '001', nama: 'TONI HERDIANA', noHp: '08988122583', jabatan: 'KETUA RT. 01/20' },
  { kodeWilayah: 'RW20-RT02', role: 'RT', rw: '020', rt: '002', nama: 'ANI YULIANI', noHp: '089517598904', jabatan: 'KETUA RT. 02/20' },
  { kodeWilayah: 'RW20-RT03', role: 'RT', rw: '020', rt: '003', nama: 'INEU ROSALINA', noHp: '085294821480', jabatan: 'KETUA RT. 03/20' },
  { kodeWilayah: 'RW20-RT04', role: 'RT', rw: '020', rt: '004', nama: 'CUCU ROHMANSYAH', noHp: '', jabatan: 'KETUA RT. 04/20' },

  { kodeWilayah: 'RW21-RT01', role: 'RT', rw: '021', rt: '001', nama: 'ENUNG NURJANAH', noHp: '085294447288', jabatan: 'KETUA RT. 01/21' },
  { kodeWilayah: 'RW21-RT02', role: 'RT', rw: '021', rt: '002', nama: 'ABUN RUHIANA', noHp: '', jabatan: 'KETUA RT. 02/21' },
  { kodeWilayah: 'RW21-RT03', role: 'RT', rw: '021', rt: '003', nama: 'NY. SRI WAHYUNI', noHp: '', jabatan: 'KETUA RT. 03/21' },
  { kodeWilayah: 'RW21-RT04', role: 'RT', rw: '021', rt: '004', nama: 'HERMAN SUDRAJAT', noHp: '', jabatan: 'KETUA RT. 04/21' },

  { kodeWilayah: 'RW22-RT01', role: 'RT', rw: '022', rt: '001', nama: 'NY. ELIN NURTINI', noHp: '', jabatan: 'KETUA RT. 01/22' },
  { kodeWilayah: 'RW22-RT02', role: 'RT', rw: '022', rt: '002', nama: 'DENI HERDIANSYAH', noHp: '082128462811', jabatan: 'KETUA RT. 02/22' },
  { kodeWilayah: 'RW22-RT03', role: 'RT', rw: '022', rt: '003', nama: 'AMAN', noHp: '081311845472', jabatan: 'KETUA RT. 03/22' },

  { kodeWilayah: 'RW23-RT01', role: 'RT', rw: '023', rt: '001', nama: 'YOGI MAULANA MALIK', noHp: '', jabatan: 'KETUA RT. 01/23' },
  { kodeWilayah: 'RW23-RT02', role: 'RT', rw: '023', rt: '002', nama: 'HOLI SUJALI', noHp: '', jabatan: 'KETUA RT. 02/23' },

  { kodeWilayah: 'RW24-RT01', role: 'RT', rw: '024', rt: '001', nama: 'SURATMAN', noHp: '', jabatan: 'KETUA RT. 01/24' },
  { kodeWilayah: 'RW24-RT02', role: 'RT', rw: '024', rt: '002', nama: 'SURYADI', noHp: '', jabatan: 'KETUA RT. 02/24' },
  { kodeWilayah: 'RW24-RT03', role: 'RT', rw: '024', rt: '003', nama: 'EDI SURYADI', noHp: '085601680082', jabatan: 'KETUA RT. 03/24' },

  { kodeWilayah: 'RW25-RT01', role: 'RT', rw: '025', rt: '001', nama: 'ADANG SUDIANTO', noHp: '', jabatan: 'KETUA RT. 01/25' },
  { kodeWilayah: 'RW25-RT02', role: 'RT', rw: '025', rt: '002', nama: 'NONOK SUTARSIH', noHp: '0895800647621', jabatan: 'KETUA RT. 02/25' },
  { kodeWilayah: 'RW25-RT03', role: 'RT', rw: '025', rt: '003', nama: 'NENG RATNINGSIH', noHp: '', jabatan: 'KETUA RT. 03/25' },
  { kodeWilayah: 'RW25-RT04', role: 'RT', rw: '025', rt: '004', nama: 'DIRIN', noHp: '', jabatan: 'KETUA RT. 04/25' },
];

export function findRwOfficial(rw: string): WilayahOfficial | undefined {
  const padded = rw.padStart(3, '0');
  return WILAYAH_DIRECTORY.find((w) => w.role === 'RW' && w.rw === padded);
}

export function findRtOfficial(rw: string, rt: string): WilayahOfficial | undefined {
  const paddedRw = rw.padStart(3, '0');
  const paddedRt = rt.padStart(3, '0');
  return WILAYAH_DIRECTORY.find(
    (w) => w.role === 'RT' && w.rw === paddedRw && w.rt === paddedRt
  );
}
