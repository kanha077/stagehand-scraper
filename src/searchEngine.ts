export interface SearchTarget {
  siteName: string;
  url: string;
}

export function generateSearchUrls(productName: string): SearchTarget[] {
  const query = encodeURIComponent(productName);
  
  return [

    { siteName: "Croma", url: `https://www.croma.com/searchB?q=${query}` },
    { siteName: "Reliance Digital", url: `https://www.reliancedigital.in/search?q=${query}` },
    
  ];
}
