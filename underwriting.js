export const DEFAULTS = { sellingPct:10, holdingPct:{light:3,medium:5,heavy:8}, profit:35000, assignment:10000, reserves:{vacancy:5,maintenance:5,capex:5,management:10}, quickExpensePct:40 };
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
export function flipMAO({arv,rehab,level="medium",sellingPct=10,holdingPct,profit=35000,otherCosts=0,assignment=10000,contingencyPct=0,askingPrice=0}={}) {
 const A=num(arv), R=num(rehab)*(1+Math.max(0,num(contingencyPct))/100), sell=A*num(sellingPct)/100;
 const hold=A*(holdingPct==null?({light:3,medium:5,heavy:8}[level]??5):num(holdingPct))/100;
 const buyerBasis=A-sell-hold-R-num(otherCosts)-num(profit);
 const sellerMAO=buyerBasis-num(assignment);
 const purchaseCeiling=buyerBasis-num(assignment);
 const buyerAllIn=purchaseCeiling+num(assignment)+R+sell+hold+num(otherCosts);
 const projectedProfit=A-buyerAllIn;
 return {arv:A,sellingCosts:sell,holdingCosts:hold,rehab:R,otherCosts:num(otherCosts),targetProfit:num(profit),buyerAcquisitionBasis:buyerBasis,buyerPurchaseCeiling:purchaseCeiling,assignmentFee:num(assignment),sellerMAO,buyerAllIn,projectedProfit,profitMargin:A?projectedProfit/A*100:0,askingPrice:num(askingPrice),askingSpread:sellerMAO-num(askingPrice),status:buyerBasis<=0||sellerMAO<0?"Fail":num(askingPrice)>0?(num(askingPrice)<=sellerMAO?"Pass":"Caution"):"Caution"};
}
export function rentalMAO({monthlyRent,taxes=0,insurance=0,utilities=0,hoa=0,otherMonthly=0,method="quick",vacancyPct=5,maintenancePct=5,capexPct=5,managementPct=10,quickExpensePct=40,targetCapRate=10,rehab=0,closingCosts=0,financingCosts=0,assignment=10000,askingPrice=0,loanAmount=0,interestRate=0,loanTermYears=30,downPayment=0,capRateDenominator="purchase price"}={}) {
 const rent=num(monthlyRent), gross=rent*12;
 const baseAnnual=num(taxes)+num(insurance)+num(utilities)+num(hoa)+num(otherMonthly)*12;
 const pct=method==="quick"?num(quickExpensePct):num(vacancyPct)+num(maintenancePct)+num(capexPct)+num(managementPct);
 const reserveAnnual=gross*pct/100;
 const expenses=baseAnnual+reserveAnnual;
 const noi=gross-expenses;
 const target=num(targetCapRate)/100;
 const maxBasis=target>0?noi/target:0;
 const maxSeller=maxBasis-num(rehab)-num(closingCosts)-num(financingCosts)-num(assignment);
 const purchasePrice=num(askingPrice)>0?num(askingPrice):maxSeller;
 const acquisitionBasis=purchasePrice+(capRateDenominator==="total acquisition basis"?num(rehab)+num(closingCosts)+num(financingCosts)+num(assignment):0);
 const capRate=acquisitionBasis>0?noi/acquisitionBasis*100:0;
 const monthlyNOI=noi/12;
 let debt=0;
 if(num(loanAmount)>0 && num(loanTermYears)>0){const n=num(loanTermYears)*12,m=num(interestRate)/1200;debt=m===0?num(loanAmount)/n:num(loanAmount)*m/(1-Math.pow(1+m,-n));}
 const cashBefore=monthlyNOI;
 const cashAfter=monthlyNOI-debt;
 const equity=num(downPayment)>0?num(downPayment)+num(rehab)+num(closingCosts)+num(financingCosts)+num(assignment):Math.max(0,purchasePrice-num(loanAmount))+num(rehab)+num(closingCosts)+num(financingCosts)+num(assignment);
 const coc=equity>0?cashAfter*12/equity*100:null;
 const band=acquisitionBasis<=0?"N/A":capRate<6?"Bad":capRate<8?"Average":capRate<10?"Good":"Very Good";
 return {grossMonthly:rent,grossAnnual:gross,expenseMethod:method,capRateDenominator,capRateBasis:acquisitionBasis,operatingExpensesAnnual:expenses,expenseReservesAnnual:reserveAnnual,baseAnnualExpenses:baseAnnual,noi,monthlyNOI,capRate,capRateBand:band,requiredBasisAtTargetCap:maxBasis,buyerAcquisitionBasis:maxBasis,assignmentFee:num(assignment),sellerMAO:maxSeller,purchasePrice,askingPrice:num(askingPrice),askingSpread:maxSeller-num(askingPrice),monthlyCashBeforeDebt:cashBefore,monthlyDebtService:debt,monthlyCashAfterDebt:cashAfter,cashOnCash:coc,status:noi<=0||maxSeller<0?"Fail":num(askingPrice)>0?(num(askingPrice)<=maxSeller?"Pass":"Caution"):"Caution"};
}
export function rehabTotal(items=[],contingencyPct=0){const subtotal=items.reduce((sum,item)=>sum+num(item.quantity)*num(item.unitCost),0);const contingency=subtotal*Math.max(0,num(contingencyPct))/100;return {subtotal,contingency,total:subtotal+contingency};}
export function filterComps(comps=[],preset="all",now=new Date(),customStart=null,customEnd=null){const end=new Date(now);let start=null;if(preset==="0-6m"){start=new Date(end);start.setMonth(start.getMonth()-6);}else if(preset==="6-12m"){start=new Date(end);start.setMonth(start.getMonth()-12);const mid=new Date(end);mid.setMonth(mid.getMonth()-6);return comps.filter(c=>new Date(c.saleDate)>=start&&new Date(c.saleDate)<mid);}else if(/^year-[1-5]$/.test(preset)){const y=Number(preset.slice(5));start=new Date(end);start.setFullYear(start.getFullYear()-y);const upper=new Date(end);upper.setFullYear(upper.getFullYear()-(y-1));return comps.filter(c=>new Date(c.saleDate)>=start&&new Date(c.saleDate)<upper);}else if(preset==="custom"){if(!customStart&&!customEnd)return comps;const lo=customStart?new Date(customStart+"T00:00:00"):new Date("0001-01-01");const hi=customEnd?new Date(customEnd+"T23:59:59.999"):new Date("9999-12-31");return comps.filter(c=>{const d=new Date(c.saleDate);return !Number.isNaN(d.getTime())&&d>=lo&&d<=hi;});}return start?comps.filter(c=>new Date(c.saleDate)>=start&&new Date(c.saleDate)<=end):comps;}
export function csvEscape(v){const s=String(v??"");return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
export function compsToCSV(rows){const keys=["address","distance","saleDate","salePrice","beds","baths","sqft","yearBuilt","propertyType","condition","source","sourceUrl","verificationStatus","notes"];return [keys.join(","),...rows.map(r=>keys.map(k=>csvEscape(r[k])).join(","))].join("\n");}

export function parseCSV(input){const rows=[];let row=[],field="",quoted=false;for(let i=0;i<input.length;i++){const ch=input[i];if(quoted){if(ch==='"'&&input[i+1]==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}else if(ch==='"')quoted=true;else if(ch===","){row.push(field);field="";}else if(ch==="\n"){row.push(field);rows.push(row);row=[];field="";}else if(ch!=="\r")field+=ch;}if(quoted)throw new Error("Unclosed quoted CSV field");if(field||row.length){row.push(field);rows.push(row);}return rows;}
