import {useEffect,useMemo,useRef,useState} from 'react';
export const centreDayKey=date=>`${date.getFullYear()}-${date.getMonth()+1}-${date.getDate()}`;

/** Local-calendar rail; follows today unless the reader chose another day. */
export function useCentreMatchdays(onSelectDay){
 const [calendar,setCalendar]=useState(()=>{const today=centreDayKey(new Date());return {today,day:today};});
 const callback=useRef(onSelectDay);callback.current=onSelectDay;
 const lastDay=useRef(calendar.day);
 useEffect(()=>{
  if(lastDay.current!==calendar.day){lastDay.current=calendar.day;callback.current?.(calendar.day);}
 },[calendar.day]);
 useEffect(()=>{
  let timer;
  const refresh=()=>{
   const now=new Date(),today=centreDayKey(now);
   setCalendar(previous=>{
    if(previous.today===today)return previous;
    const [year,month,day]=previous.day.split('-').map(Number);
    const selected=new Date(year,month-1,day);
    const offset=Math.round((selected-new Date(now.getFullYear(),now.getMonth(),now.getDate()))/86400000);
    return {today,day:previous.day===previous.today||offset < -4||offset > 5?today:previous.day};
   });
   clearTimeout(timer);
   timer=setTimeout(refresh,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()-now.getTime()+50);
  };
  refresh();
  document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);};
 },[]);
 const days=useMemo(()=>{
  const [year,month,day]=calendar.today.split('-').map(Number);
  return Array.from({length:10},(_,index)=>{
   const date=new Date(year,month-1,day+index-4);
   return {key:centreDayKey(date),day:date.getDate(),weekday:date.toLocaleDateString('en-GB',{weekday:'short'}),label:date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})};
  });
 },[calendar.today]);
 return {days,day:calendar.day,todayKey:calendar.today,setDay:day=>setCalendar(previous=>({...previous,day}))};
}
