package com.example.calculator;

import jakarta.jws.WebMethod;
import jakarta.xml.ws.Service;
import jakarta.xml.ws.WebServiceClient;

@WebServiceClient(
    name = "CalculatorService",
    targetNamespace = "http://example.com/calculator",
    wsdlLocation = "calculator.wsdl")
public class CalculatorClient extends jakarta.xml.ws.Service {

  public CalculatorClient() {
    super(CalculatorClient.class.getResource("calculator.wsdl"), null);
  }

  @WebMethod
  public int add(int a, int b) {
    throw new UnsupportedOperationException("stub");
  }
}
