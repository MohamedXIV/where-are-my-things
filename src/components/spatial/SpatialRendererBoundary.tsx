import { Component, type ReactNode } from 'react';
import { Button } from '../ui/button';

interface Props{children:ReactNode;language:'en'|'ar';onFallback:()=>void}
export class SpatialRendererBoundary extends Component<Props,{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  const ar=this.props.language==='ar';
  return <div className="p-4 space-y-2" role="alert"><p>{ar?'تعذّر تحميل العرض ثلاثي الأبعاد.':'Could not load the 3D renderer.'}</p><Button type="button" onClick={this.props.onFallback}>{ar?'العودة إلى 2D':'Return to 2D'}</Button></div>;
 }
}
